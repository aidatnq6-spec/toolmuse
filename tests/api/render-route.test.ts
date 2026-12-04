import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST } from "@/app/api/projects/[id]/render/route";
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

const post = async (userId: string, body: unknown) =>
  new Request("http://localhost/x", {
    method: "POST",
    headers: { cookie: `${SESSION_COOKIE}=${await createSession(userId)}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("POST /api/projects/[id]/render", () => {
  it("refuses while a scene has no video", async () => {
    const { user, project } = await seedProject();
    await seedScenes(project.id, 2, { imageStatus: "done", videoStatus: "idle" });
    const res = await POST(await post(user.id, {}), ctx({ id: project.id }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Còn cảnh chưa có video, hãy tạo video cho tất cả cảnh");
  });

  it("queues a render with validated settings", async () => {
    const { user, project } = await seedProject();
    await seedScenes(project.id, 2, { imageStatus: "done", videoStatus: "done", videoKey: "v" });
    const res = await POST(await post(user.id, { subtitles: false, speed: 1.25 }), ctx({ id: project.id }));
    expect(res.status).toBe(200);
    const render = await db.render.findFirstOrThrow({ where: { projectId: project.id } });
    expect(render.status).toBe("queued");
    expect(render.settings).toMatchObject({ subtitles: false, speed: 1.25, fontSize: "vua" });
    expect(await db.job.count({ where: { type: "render" } })).toBe(1);
  });

  it("rejects a logo that is not this project's logo", async () => {
    const { user, project } = await seedProject();
    await seedScenes(project.id, 1, { imageStatus: "done", videoStatus: "done", videoKey: "v" });
    const res = await POST(await post(user.id, { logoAssetId: "not-mine" }), ctx({ id: project.id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Không tìm thấy logo");
  });

  it("rejects a music asset from another project", async () => {
    const { user, project } = await seedProject();
    await seedScenes(project.id, 1, { imageStatus: "done", videoStatus: "done", videoKey: "v" });
    const res = await POST(await post(user.id, { musicAssetId: "not-mine" }), ctx({ id: project.id }));
    expect(res.status).toBe(400);
  });
});
