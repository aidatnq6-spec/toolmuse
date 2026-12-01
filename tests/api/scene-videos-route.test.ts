import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST as generateAll } from "@/app/api/projects/[id]/scenes/videos/route";
import { POST as regenerate } from "@/app/api/scenes/[sceneId]/video/route";
import { db } from "@/lib/db";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { stopQueue } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";
import { ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(resetDb);

const post = async (userId: string) =>
  new Request("http://localhost/x", { method: "POST", headers: { cookie: `${SESSION_COOKIE}=${await createSession(userId)}` } });

describe("scene video routes", () => {
  it("queues only scenes whose image is done", async () => {
    const { user, project } = await seedProject();
    const scenes = await seedScenes(project.id, 3);
    await db.scene.updateMany({ where: { id: { in: [scenes[0].id, scenes[2].id] } }, data: { imageStatus: "done", imageKey: "k" } });
    const body = await (await generateAll(await post(user.id), ctx({ id: project.id }))).json();
    expect(body).toEqual({ queued: 2, skipped: 1 });
    expect(await db.job.count({ where: { type: "scene_video" } })).toBe(2);
  });

  it("refuses a video for a scene without an approved image", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1);
    const res = await regenerate(await post(user.id), ctx({ sceneId: scene.id }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Cần tạo ảnh cảnh này trước");
  });

  it("refuses while the scene video is in progress", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "k" });
    expect((await regenerate(await post(user.id), ctx({ sceneId: scene.id }))).status).toBe(200);
    expect((await regenerate(await post(user.id), ctx({ sceneId: scene.id }))).status).toBe(409);
  });
});
