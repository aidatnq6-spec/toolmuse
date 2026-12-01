import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const generateContent = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));

import { handleRender } from "@/worker/handlers/render";
import { db } from "@/lib/db";
import { getObject, putObject, projectKey } from "@/lib/storage";
import { probe, runFfmpeg } from "@/lib/media/ffmpeg";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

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
  generateContent.mockResolvedValue({ text: JSON.stringify({ caption: "Dê nỉ xinh lắm nha", hashtags: ["tet", "#Tet", "trang tri tet"] }) });
});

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
    generateContent.mockImplementation(async () => {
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

  it("fails with a clear message when a scene has no video", async () => {
    const { user, project } = await projectWithVideos(2);
    await db.scene.updateMany({ where: { projectId: project.id, index: 1 }, data: { videoStatus: "failed" } });
    await db.render.create({ data: { projectId: project.id, settings: {} } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await expect(handleRender(job, { apiKey: "k" })).rejects.toMatchObject({ userMessage: "Còn cảnh chưa có video, hãy tạo video cho tất cả cảnh" });
    expect((await db.render.findFirstOrThrow()).status).toBe("failed");
  });
});
