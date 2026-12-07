import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { enqueueRenderSheet } from "@/lib/jobs/render-sheet";
import { UserError } from "@/lib/google/errors";
import { captionRender } from "@/lib/google/caption";
import { googleClient } from "@/lib/google/client";
import { loadBrandLook } from "@/lib/brand/look";
import { detectSpeechBounds, mergeScenes, probe, sceneStarts, transitionSeconds, type SpeechBounds } from "@/lib/media/ffmpeg";
import { pickKeytexts } from "@/lib/media/keytext";
import { planSfx, KEYTEXT_POP_SECONDS, type SfxEvent } from "@/lib/media/sfx";
import { buildAss, keytextTimes, RenderSettingsSchema } from "@/lib/media/subtitles";
import { ProjectConfigSchema } from "@/lib/project/options";
import { getObject, projectKey, putObject } from "@/lib/storage";
import { projectOf, registerHandler, type HandlerCtx } from "@/worker/runner";

export const MISSING_VIDEO = "Còn cảnh chưa có video, hãy tạo video cho tất cả cảnh";
export const MISSING_VOICE = "Còn cảnh chưa có giọng đọc, hãy tạo lại video cảnh đó";

const userMessageOf = (err: unknown) => (err as { userMessage?: string })?.userMessage ?? "Lỗi không xác định, vui lòng thử lại";

/** Writes "GHÉP THÀNH VIDEO" progress for the UI, at most once a second (and always the final value). */
function progressWriter(renderId: string) {
  let last = 0;
  return async (progress: number, progressText: string, force = false) => {
    const now = Date.now();
    if (!force && now - last < 1000) return;
    last = now;
    await db.render.update({ where: { id: renderId }, data: { progress, progressText } }).catch(() => {});
  };
}

export async function handleRender(job: Job, ctx: HandlerCtx): Promise<void> {
  const projectId = projectOf(job);
  const render = await db.render.findFirstOrThrow({
    where: { projectId: projectId, status: { in: ["queued", "running"] } },
    orderBy: { createdAt: "desc" },
  });
  await db.render.update({ where: { id: render.id }, data: { status: "running", error: null, progress: 0, progressText: "Chuẩn bị…" } });
  const report = progressWriter(render.id);
  const dir = mkdtempSync(join(tmpdir(), "muse-job-"));
  try {
    const settings = RenderSettingsSchema.parse(render.settings ?? {});
    const project = await db.project.findUniqueOrThrow({ where: { id: projectId } });
    const config = ProjectConfigSchema.safeParse(project.config);
    const aspect = config.success ? config.data.aspectRatio : "9:16";
    const scenes = await db.scene.findMany({ where: { projectId: projectId }, orderBy: { index: "asc" } });
    if (!scenes.length || scenes.some((s) => s.videoStatus !== "done" || !s.videoKey)) throw new UserError(MISSING_VIDEO);
    const tts = env.AUDIO_MODE === "tts";
    if (tts && scenes.some((s) => s.dialogue && !s.audioKey)) throw new UserError(MISSING_VOICE);

    const download = async (key: string, name: string) => {
      const path = join(dir, name);
      writeFileSync(path, await getObject(key));
      return path;
    };
    const clips = await Promise.all(scenes.map((s) => download(s.videoKey!, `clip-${s.index}.mp4`)));
    const audio = tts
      ? await Promise.all(scenes.map((s) => (s.audioKey ? download(s.audioKey, `voice-${s.index}.wav`) : null)))
      : undefined;

    // "Phân tích cảnh i/n": silence bounds (if asked) and the kept duration of each scene.
    const trim: (SpeechBounds | null)[] = [];
    const durations: number[] = [];
    for (const [i, clip] of clips.entries()) {
      await report(Math.round((i / clips.length) * 10), `Phân tích cảnh ${i + 1}/${clips.length}…`, true);
      const bounds = settings.trimSilence && !scenes[i].muteOnMerge ? await detectSpeechBounds(clip) : null;
      trim.push(bounds);
      durations.push(bounds ? bounds.end - bounds.start : (await probe(clip)).duration);
    }

    const assetPath = async (where: { id?: string; kind: "music" | "logo" | "product" }, name: string) => {
      const asset = await db.asset.findFirst({ where: { projectId: projectId, ...where }, orderBy: { order: "asc" } });
      return asset ? download(asset.storageKey, name) : undefined;
    };
    const musicPath = settings.musicAssetId ? await assetPath({ id: settings.musicAssetId, kind: "music" }, "music") : undefined;
    // The kit is optional: with none (or a deleted one) look is null and everything renders as before.
    const fontsFrom = join(dir, "brand-fonts");
    const look = await loadBrandLook(project.brandKitId, job.userId, fontsFrom);
    let logoPath = settings.logoAssetId ? await assetPath({ id: settings.logoAssetId, kind: "logo" }, "logo.png") : undefined;
    if (!logoPath && !settings.logoAssetId && settings.useBrandLogo && look?.logo) {
      logoPath = join(dir, "brand-logo.png");
      writeFileSync(logoPath, look.logo);
    }
    const ctaImage = settings.ctaEnd ? await assetPath({ kind: "product" }, "cta.jpg") : undefined;

    // Muted scenes get neither subtitles nor keytext.
    const dialogues = scenes.map((s) => (s.muteOnMerge ? "" : s.dialogue));
    let assPath: string | undefined;
    let keytextMoments: number[] = [];
    if ((settings.subtitles || settings.keytext) && dialogues.some((d) => d.trim())) {
      let keytexts: string[][] = [];
      if (settings.keytext) {
        await report(10, "Chọn từ khóa…", true);
        const ai = env.MEDIA_MODE === "offline" || !ctx.apiKey ? null : googleClient(ctx.apiKey);
        keytexts = await pickKeytexts(ai, dialogues);
      }
      // Transitions overlap neighbouring scenes, so subtitles follow the merged timeline.
      const starts = sceneStarts(durations, transitionSeconds(settings.transition, durations));
      const subScenes = dialogues.map((dialogue, i) => ({ dialogue, durationSec: durations[i], start: starts[i], keytexts: keytexts[i] }));
      // Sound moments come from the same placement as the ASS, so a pop lands when the keytext reaches full size.
      keytextMoments = keytextTimes(subScenes, settings).map((t0) => t0 + KEYTEXT_POP_SECONDS);
      assPath = join(dir, "subs.ass");
      writeFileSync(assPath, buildAss(subScenes, settings, aspect, look), "utf8");
    }

    // Planned here, not in mergeScenes: the AI-picked keytexts and the trimmed durations are only known in this handler,
    // and these are the same durations mergeScenes renders (it probes the same clips with the same trim).
    let sfx: SfxEvent[] | undefined;
    if (settings.sfx) {
      const d = durations.map((x) => Math.max(0.1, x));
      const t = transitionSeconds(settings.transition, d);
      const scenesEnd = (d.reduce((a, b) => a + b, 0) - (d.length - 1) * t) / settings.speed;
      sfx = planSfx({ durations: d, transition: settings.transition, t, speed: settings.speed, keytextMoments, ctaStart: ctaImage ? scenesEnd : null });
    }

    const out = join(dir, "out.mp4");
    await mergeScenes({
      clips,
      audio,
      trim,
      mute: scenes.map((s) => s.muteOnMerge),
      assPath,
      look,
      fontsFrom,
      musicPath,
      logoPath,
      cta: ctaImage ? { imagePath: ctaImage, text: settings.ctaText } : undefined,
      sfx,
      aspect,
      settings,
      out,
      onProgress: (pct) => void report(10 + Math.round(pct * 0.8), `Ghép video… ${pct}%`),
    });
    await report(90, "Lưu video…", true);
    const outputKey = projectKey(job.userId, projectId, `renders/${render.id}.mp4`);
    await putObject(outputKey, readFileSync(out), "video/mp4");
    await db.render.update({ where: { id: render.id }, data: { outputKey } });

    // Caption before "done": the UI stops polling once the render is done.
    await report(95, "Viết caption…", true);
    try {
      await captionRender(googleClient(ctx.apiKey), render.id);
    } catch (err) {
      console.error(`[render] caption failed for ${render.id}:`, (err as Error)?.message);
    }

    await db.$transaction([
      db.render.update({ where: { id: render.id }, data: { status: "done", progress: 100, progressText: "Xong" } }),
      db.project.update({ where: { id: projectId }, data: { status: "done" } }),
    ]);
    await enqueueRenderSheet(render, job.userId);
  } catch (err) {
    await db.render.update({ where: { id: render.id }, data: { status: "failed", error: userMessageOf(err) } });
    await db.project.update({ where: { id: projectId }, data: { status: "scripted" } });
    throw err;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

registerHandler("render", handleRender);
