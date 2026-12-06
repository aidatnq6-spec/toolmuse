import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

const { googleVideo, orVideo } = vi.hoisted(() => {
  process.env.MEDIA_MODE = "google";
  return { googleVideo: vi.fn(), orVideo: vi.fn() };
});
vi.mock("@/lib/google/video", async (orig) => ({ ...(await orig<object>()), generateSceneVideo: googleVideo }));
vi.mock("@/lib/openrouter/video", async (orig) => ({ ...(await orig<object>()), generateSceneVideoOpenRouter: orVideo }));

import sharp from "sharp";
import { db } from "@/lib/db";
import { KeyError, saveUserKey } from "@/lib/apikey";
import { handleSceneVideo } from "@/worker/handlers/scene-video";
import { getObject, putObject, projectKey } from "@/lib/storage";
import { stopQueue } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

const OR_KEY = "sk-or-v1-abcdefghijklmnopqrstuvwxyz0001";
let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(async () => {
  await resetDb();
  googleVideo.mockReset();
  orVideo.mockReset();
});

async function sceneWithImage(videoVia?: string) {
  const { user, project } = await seedProject();
  await saveUserKey(user.id, OR_KEY, "openrouter");
  const key = projectKey(user.id, project.id, "scenes/0/image.png");
  await putObject(key, await sharp({ create: { width: 108, height: 192, channels: 3, background: "#c33" } }).png().toBuffer(), "image/png");
  const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: key });
  if (videoVia) await db.scene.update({ where: { id: scene.id }, data: { videoVia } });
  const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_video", sceneId: scene.id } });
  return { scene, job };
}

describe("scene_video on a Google project", () => {
  it("Google video quota → OpenRouter video, videoVia openrouter", async () => {
    const { scene, job } = await sceneWithImage();
    googleVideo.mockRejectedValue(new KeyError("quota"));
    orVideo.mockResolvedValue(Buffer.from("or-mp4"));
    await handleSceneVideo(job, { apiKey: "AIzaSyTESTKEY000000000000000000000000" });
    expect(orVideo.mock.calls[0][0]).toBe(OR_KEY);
    const after = await db.scene.findUniqueOrThrow({ where: { id: scene.id } });
    expect(after).toMatchObject({ videoStatus: "done", videoVia: "openrouter" });
    expect((await getObject(after.videoKey!)).toString()).toBe("or-mp4");
  });

  it("a Google clip clears the OpenRouter mark", async () => {
    const { scene, job } = await sceneWithImage("openrouter");
    googleVideo.mockResolvedValue(Buffer.from("g-mp4"));
    await handleSceneVideo(job, { apiKey: "AIzaSyTESTKEY000000000000000000000000" });
    expect(orVideo).not.toHaveBeenCalled();
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).videoVia).toBeNull();
  });
});
