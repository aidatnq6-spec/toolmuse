import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const generateContent = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));

import { handleRender } from "@/worker/handlers/render";
import { db } from "@/lib/db";
import { getObject, putObject, projectKey, brandKey } from "@/lib/storage";
import { probe, runFfmpeg } from "@/lib/media/ffmpeg";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";
import { createKit, deleteKit } from "@/lib/brand/kits";

let stop: () => Promise<void>;
const dir = mkdtempSync(join(tmpdir(), "muse-rt-"));
let clip: Buffer;

beforeAll(async () => {
  stop = await startFakeS3();
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=24:duration=2", "-f", "lavfi", "-i", "sine=duration=2", "-shortest", "-pix_fmt", "yuv420p", join(dir, "c.mp4")]);
  clip = readFileSync(join(dir, "c.mp4"));
}, 60_000);
afterAll(() => stop());
beforeEach(async () => {
  await resetDb();
  generateContent.mockReset();
  generateContent.mockImplementation(async (req: { contents: string }) => ({
    text: isCaption(req) ? JSON.stringify({ caption: "Dê nỉ xinh lắm nha", hashtags: ["tet", "#Tet", "trang tri tet"] }) : JSON.stringify([["lời"]]),
  }));
});

/** The render makes two Gemini calls: keytext first, then the caption. */
const isCaption = (req: { contents: string }) => req.contents.includes("Lời thoại video");

async function projectWithVideos(n: number) {
  const { user, project } = await seedProject({ sceneCount: n });
  const scenes = await seedScenes(project.id, n, { imageStatus: "done", imageKey: "img", videoStatus: "done" });
  for (const s of scenes) {
    const key = projectKey(user.id, project.id, `scenes/${s.index}/video.mp4`);
    await putObject(key, clip, "video/mp4");
    await db.scene.update({ where: { id: s.id }, data: { videoKey: key } });
  }
  return { user, project };
}

describe("handleRender", () => {
  it("merges all scene videos into one stored mp4 and marks render and project done", async () => {
    const { user, project } = await projectWithVideos(2);
    await db.render.create({ data: { projectId: project.id, settings: { subtitles: true } } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await handleRender(job, { apiKey: "k" });

    const render = await db.render.findFirstOrThrow({ where: { projectId: project.id } });
    expect(render.status).toBe("done");
    const out = join(dir, "out.mp4");
    (await import("node:fs")).writeFileSync(out, await getObject(render.outputKey!));
    const info = await probe(out);
    expect(info).toMatchObject({ width: 1080, height: 1920 });
    expect(info.duration).toBeCloseTo(4, 0);
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe("done");
    expect(await db.job.findMany({ where: { type: "render_sheet" } })).toMatchObject([{ renderId: render.id, projectId: project.id, userId: user.id, status: "queued" }]);
  }, 120_000);

  it("stores caption and hashtags after merging", async () => {
    const { user, project } = await projectWithVideos(1);
    await db.render.create({ data: { projectId: project.id, settings: {} } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await handleRender(job, { apiKey: "k" });
    const render = await db.render.findFirstOrThrow();
    expect(render.caption).toBe("Dê nỉ xinh lắm nha");
    expect(render.hashtags).toEqual(["#tet", "#trangtritet"]);
  }, 120_000);

  it("writes the caption before the render is marked done, so the UI never sees done without it", async () => {
    const { user, project } = await projectWithVideos(1);
    const statusDuringCaption: string[] = [];
    generateContent.mockImplementation(async (req: { contents: string }) => {
      if (!isCaption(req)) return { text: "[]" };
      statusDuringCaption.push((await db.render.findFirstOrThrow()).status);
      return { text: JSON.stringify({ caption: "Xinh", hashtags: ["tet"] }) };
    });
    await db.render.create({ data: { projectId: project.id, settings: {} } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await handleRender(job, { apiKey: "k" });
    expect(statusDuringCaption).toEqual(["running"]);
    expect((await db.render.findFirstOrThrow()).caption).toBe("Xinh");
  }, 120_000);

  it("keeps the render done when the caption fails", async () => {
    const { user, project } = await projectWithVideos(1);
    generateContent.mockRejectedValue(Object.assign(new Error("x"), { status: 500 }));
    await db.render.create({ data: { projectId: project.id, settings: {} } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await handleRender(job, { apiKey: "k" });
    const render = await db.render.findFirstOrThrow();
    expect(render.status).toBe("done");
    expect(render.caption).toBeNull();
  }, 120_000);

  it("adds the CTA card from the product photo, overlays the logo and reports progress", async () => {
    const { user, project } = await projectWithVideos(1);
    const logoKey = projectKey(user.id, project.id, "logo/l.png");
    const sharp = (await import("sharp")).default;
    await putObject(logoKey, await sharp({ create: { width: 300, height: 120, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer(), "image/png");
    const logo = await db.asset.create({ data: { projectId: project.id, kind: "logo", storageKey: logoKey, mime: "image/png", order: 0 } });
    await db.scene.updateMany({ where: { projectId: project.id }, data: { muteOnMerge: true } });
    await db.render.create({ data: { projectId: project.id, settings: { ctaEnd: true, logoAssetId: logo.id, trimSilence: true } } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await handleRender(job, { apiKey: "k" });

    const render = await db.render.findFirstOrThrow({ where: { projectId: project.id } });
    expect(render).toMatchObject({ status: "done", progress: 100 });
    const out = join(dir, "cta.mp4");
    (await import("node:fs")).writeFileSync(out, await getObject(render.outputKey!));
    const info = await probe(out);
    expect(info.duration).toBeGreaterThan(2 + 2.5 - 0.3);
    expect(info.duration).toBeLessThan(2 + 2.5 + 0.3);
  }, 120_000);

  it("asks Gemini for keytext once and still renders, with a transition, when that call fails", async () => {
    const { user, project } = await projectWithVideos(2);
    generateContent.mockImplementation(async (req: { contents: string }) => {
      if (!isCaption(req)) throw Object.assign(new Error("x"), { status: 500 });
      return { text: JSON.stringify({ caption: "c", hashtags: [] }) };
    });
    await db.render.create({ data: { projectId: project.id, settings: { subtitles: false, keytext: true, transition: "hoa_mo" } } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await handleRender(job, { apiKey: "k" });
    const render = await db.render.findFirstOrThrow();
    expect(render.status).toBe("done");
    expect(generateContent.mock.calls.filter(([req]) => !isCaption(req))).toHaveLength(1);
    const out = join(dir, "kt.mp4");
    (await import("node:fs")).writeFileSync(out, await getObject(render.outputKey!));
    const d = (await probe(out)).duration;
    expect(d).toBeGreaterThan(3.6 - 0.15);
    expect(d).toBeLessThan(3.6 + 0.15);
  }, 120_000);

  it("does not call Gemini for keytext when keytext is off", async () => {
    const { user, project } = await projectWithVideos(1);
    await db.render.create({ data: { projectId: project.id, settings: { keytext: false } } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await handleRender(job, { apiKey: "k" });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(isCaption(generateContent.mock.calls[0][0])).toBe(true);
  }, 120_000);

  it("fails with a clear message when a scene has no video", async () => {
    const { user, project } = await projectWithVideos(2);
    await db.scene.updateMany({ where: { projectId: project.id, index: 1 }, data: { videoStatus: "failed" } });
    await db.render.create({ data: { projectId: project.id, settings: {} } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await expect(handleRender(job, { apiKey: "k" })).rejects.toMatchObject({ userMessage: "Còn cảnh chưa có video, hãy tạo video cho tất cả cảnh" });
    expect((await db.render.findFirstOrThrow()).status).toBe("failed");
  });
});

describe("handleRender with a brand kit", () => {
  const kitInput = { name: "K", primary: "#112233", accent: "#F9B800", text: "#FFFFFF", headingFont: "bundled:montserrat", bodyFont: "bundled:lexend" };

  async function kitWithLogo(userId: string) {
    const kit = await createKit(userId, kitInput);
    const sharp = (await import("sharp")).default;
    const logoKey = brandKey(userId, "logo/k.png");
    await putObject(logoKey, await sharp({ create: { width: 600, height: 600, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } } }).png().toBuffer(), "image/png");
    await db.brandKit.update({ where: { id: kit.id }, data: { logoKey } });
    return kit;
  }

  /** Mean red-minus-green of the top-right corner of the first frame: a red logo pushes it up. */
  async function cornerRedness(renderId: string, name: string) {
    const render = await db.render.findUniqueOrThrow({ where: { id: renderId } });
    const out = join(dir, `${name}.mp4`);
    (await import("node:fs")).writeFileSync(out, await getObject(render.outputKey!));
    const png = join(dir, `${name}.png`);
    await runFfmpeg(["-y", "-i", out, "-vf", "crop=180:180:860:50,scale=1:1", "-frames:v", "1", png]);
    const sharp = (await import("sharp")).default;
    const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    return data[0] - data[1];
  }

  async function renderWith(brandKitId: string | null, settings: object = {}) {
    const { user, project } = await projectWithVideos(1);
    return { user, project, ...(await renderIn(user.id, project.id, brandKitId, settings)) };
  }
  async function renderIn(userId: string, projectId: string, brandKitId: string | null, settings: object) {
    await db.project.update({ where: { id: projectId }, data: { brandKitId } });
    const render = await db.render.create({ data: { projectId, settings: { subtitles: false, keytext: false, ...settings } } });
    const job = await db.job.create({ data: { userId, projectId, type: "render" } });
    await handleRender(job, { apiKey: "k" });
    return { render: await db.render.findUniqueOrThrow({ where: { id: render.id } }) };
  }

  it("uses the kit logo when the project has no own logo", async () => {
    const plain = await renderWith(null);
    const { user, project } = await projectWithVideos(1);
    const kit = await kitWithLogo(user.id);
    const branded = await renderIn(user.id, project.id, kit.id, {});
    expect(branded.render.status).toBe("done");
    const base = await cornerRedness(plain.render.id, "plain");
    const withLogo = await cornerRedness(branded.render.id, "branded");
    expect(withLogo - base).toBeGreaterThan(60);
  }, 180_000);

  it("leaves the kit logo off when useBrandLogo is false", async () => {
    const { user, project } = await projectWithVideos(1);
    const kit = await kitWithLogo(user.id);
    const off = await renderIn(user.id, project.id, kit.id, { useBrandLogo: false });
    const on = await renderIn(user.id, project.id, kit.id, {});
    expect(await cornerRedness(on.render.id, "on")).toBeGreaterThan((await cornerRedness(off.render.id, "off")) + 60);
  }, 180_000);

  it("renders today's look after the kit was deleted", async () => {
    const { user, project } = await projectWithVideos(1);
    const kit = await createKit(user.id, kitInput);
    await db.project.update({ where: { id: project.id }, data: { brandKitId: kit.id } });
    await deleteKit(user.id, kit.id);
    const { render } = await renderIn(user.id, project.id, (await db.project.findUniqueOrThrow({ where: { id: project.id } })).brandKitId, {});
    expect(render.status).toBe("done");
  }, 120_000);

  it("renders subtitles and the CTA card with the kit fonts", async () => {
    const { user, project } = await projectWithVideos(1);
    const kit = await createKit(user.id, kitInput);
    const sharp = (await import("sharp")).default;
    const key = projectKey(user.id, project.id, "p.png");
    await putObject(key, await sharp({ create: { width: 400, height: 400, channels: 3, background: "#e33" } }).png().toBuffer(), "image/png");
    await db.asset.create({ data: { projectId: project.id, kind: "product", storageKey: key, mime: "image/png", order: 0 } });
    const { render } = await renderIn(user.id, project.id, kit.id, { subtitles: true, ctaEnd: true });
    expect(render.status).toBe("done");
  }, 120_000);
});
