import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { UserError } from "@/lib/google/errors";
import { captionRender } from "@/lib/google/caption";
import { googleClient } from "@/lib/google/client";
import { mergeScenes, probe } from "@/lib/media/ffmpeg";
import { buildAss, RenderSettingsSchema } from "@/lib/media/subtitles";
import { getObject, projectKey, putObject } from "@/lib/storage";
import { registerHandler, type HandlerCtx } from "@/worker/runner";

export const MISSING_VIDEO = "Còn cảnh chưa có video, hãy tạo video cho tất cả cảnh";
export const MISSING_VOICE = "Còn cảnh chưa có giọng đọc, hãy tạo lại video cảnh đó";

const userMessageOf = (err: unknown) => (err as { userMessage?: string })?.userMessage ?? "Lỗi không xác định, vui lòng thử lại";

/** After merging: write caption + hashtags. Failure leaves the render done with an empty caption. */
const afterRender = async (_job: Job, ctx: HandlerCtx, renderId: string) => {
  await captionRender(googleClient(ctx.apiKey), renderId);
};

export async function handleRender(job: Job, ctx: HandlerCtx): Promise<void> {
  const render = await db.render.findFirstOrThrow({
    where: { projectId: job.projectId, status: { in: ["queued", "running"] } },
    orderBy: { createdAt: "desc" },
  });
  await db.render.update({ where: { id: render.id }, data: { status: "running", error: null } });
  const dir = mkdtempSync(join(tmpdir(), "muse-job-"));
  try {
    const settings = RenderSettingsSchema.parse(render.settings ?? {});
    const scenes = await db.scene.findMany({ where: { projectId: job.projectId }, orderBy: { index: "asc" } });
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

    let musicPath: string | undefined;
    if (settings.musicAssetId) {
      const music = await db.asset.findFirst({ where: { id: settings.musicAssetId, projectId: job.projectId, kind: "music" } });
      if (music) musicPath = await download(music.storageKey, "music");
    }

    let assPath: string | undefined;
    if (settings.subtitles && scenes.some((s) => s.dialogue.trim())) {
      const durations = await Promise.all(clips.map(async (c) => (await probe(c)).duration));
      assPath = join(dir, "subs.ass");
      writeFileSync(assPath, buildAss(scenes.map((s, i) => ({ dialogue: s.dialogue, durationSec: durations[i] })), settings), "utf8");
    }

    const out = join(dir, "out.mp4");
    await mergeScenes({ clips, audio, assPath, musicPath, settings, out });
    const outputKey = projectKey(job.userId, job.projectId, `renders/${render.id}.mp4`);
    await putObject(outputKey, readFileSync(out), "video/mp4");
    await db.render.update({ where: { id: render.id }, data: { outputKey } });

    // Caption before "done": the UI stops polling once the render is done.
    try {
      await afterRender(job, ctx, render.id);
    } catch (err) {
      console.error(`[render] caption failed for ${render.id}:`, (err as Error)?.message);
    }

    await db.$transaction([
      db.render.update({ where: { id: render.id }, data: { status: "done" } }),
      db.project.update({ where: { id: job.projectId }, data: { status: "done" } }),
    ]);
  } catch (err) {
    await db.render.update({ where: { id: render.id }, data: { status: "failed", error: userMessageOf(err) } });
    await db.project.update({ where: { id: job.projectId }, data: { status: "scripted" } });
    throw err;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

registerHandler("render", handleRender);
