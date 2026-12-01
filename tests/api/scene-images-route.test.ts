import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST as generateAll } from "@/app/api/projects/[id]/scenes/images/route";
import { POST as regenerate } from "@/app/api/scenes/[sceneId]/image/route";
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

describe("scene image routes", () => {
  it("queues every scene that has no image yet and skips done ones", async () => {
    const { user, project } = await seedProject();
    const scenes = await seedScenes(project.id, 3);
    await db.scene.update({ where: { id: scenes[0].id }, data: { imageStatus: "done", imageKey: "k" } });
    const res = await generateAll(await post(user.id), ctx({ id: project.id }));
    expect((await res.json()).queued).toBe(2);
    expect(await db.job.count({ where: { type: "scene_image" } })).toBe(2);
    const after = await db.scene.findMany({ where: { projectId: project.id }, orderBy: { index: "asc" } });
    expect(after.map((s) => s.imageStatus)).toEqual(["done", "queued", "queued"]);
  });

  it("regenerates one scene, refusing while it is already in progress", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "k" });
    expect((await regenerate(await post(user.id), ctx({ sceneId: scene.id }))).status).toBe(200);
    expect((await regenerate(await post(user.id), ctx({ sceneId: scene.id }))).status).toBe(409);
  });

  it("hides other users' scenes", async () => {
    const { project } = await seedProject();
    const other = await seedProject();
    const [scene] = await seedScenes(project.id, 1);
    expect((await regenerate(await post(other.user.id), ctx({ sceneId: scene.id }))).status).toBe(404);
  });
});
