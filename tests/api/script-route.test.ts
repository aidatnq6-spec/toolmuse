import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST, PUT } from "@/app/api/projects/[id]/script/route";
import { db } from "@/lib/db";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { stopQueue } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";
import { ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes, validConfig } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(resetDb);

const cookieFor = async (userId: string) => `${SESSION_COOKIE}=${await createSession(userId)}`;
const req = (method: string, cookie: string, body?: unknown) =>
  new Request("http://localhost/x", {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

describe("POST /api/projects/[id]/script", () => {
  it("refuses to start with neither an idea nor a product", async () => {
    const { user, project } = await seedProject({ withAssets: false });
    await db.project.update({ where: { id: project.id }, data: { config: { ...validConfig, productName: "" } } });
    const res = await POST(req("POST", await cookieFor(user.id)), ctx({ id: project.id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Mẫu kịch bản này cần tên hoặc ảnh sản phẩm — hoặc chọn “Ý tưởng tự do” và nhập ý tưởng");
  });

  it("starts an idea-only project on the idea template", async () => {
    const { user, project } = await seedProject({ withAssets: false });
    await db.project.update({ where: { id: project.id }, data: { config: { ...validConfig, productName: "", idea: "cô gái dắt mèo", templateId: "y_tuong" } } });
    const res = await POST(req("POST", await cookieFor(user.id)), ctx({ id: project.id }));
    expect(res.status).toBe(200);
    expect(await db.job.count({ where: { projectId: project.id, type: "script" } })).toBe(1);
  });

  it("refuses a sales template without a product and keeps the template", async () => {
    const { user, project } = await seedProject({ withAssets: false });
    await db.project.update({ where: { id: project.id }, data: { config: { ...validConfig, productName: "", idea: "cô gái dắt mèo" } } });
    const res = await POST(req("POST", await cookieFor(user.id)), ctx({ id: project.id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Mẫu kịch bản này cần tên hoặc ảnh sản phẩm — hãy chọn “Ý tưởng tự do”");
    const saved = await db.project.findUniqueOrThrow({ where: { id: project.id } });
    expect((saved.config as { templateId: string }).templateId).toBe("review");
  });

  it("refuses to start with an incomplete config", async () => {
    const { user, project } = await seedProject();
    await db.project.update({ where: { id: project.id }, data: { config: {} } });
    const res = await POST(req("POST", await cookieFor(user.id)), ctx({ id: project.id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Hãy hoàn tất phần cấu hình trước");
  });

  it("re-runs the script while only a contact-sheet job is pending", async () => {
    const { user, project } = await seedProject();
    await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render_sheet", status: "queued" } });
    const res = await POST(req("POST", await cookieFor(user.id)), ctx({ id: project.id }));
    expect(res.status).toBe(200);
  });

  it("queues a script job and marks the project scripting", async () => {
    const { user, project } = await seedProject();
    const res = await POST(req("POST", await cookieFor(user.id)), ctx({ id: project.id }));
    expect(res.status).toBe(200);
    expect(await db.job.count({ where: { projectId: project.id, type: "script", status: "queued" } })).toBe(1);
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe("scripting");
  });

  it("refuses to start without an API key", async () => {
    const { user, project } = await seedProject({ withKey: false });
    const res = await POST(req("POST", await cookieFor(user.id)), ctx({ id: project.id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Bạn chưa nhập API key");
  });

  it("refuses to re-script while scene images or videos are being made", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "k" });
    await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_video", sceneId: scene.id, status: "running" } });
    const res = await POST(req("POST", await cookieFor(user.id)), ctx({ id: project.id }));
    expect(res.status).toBe(409);
    expect(await db.scene.count({ where: { projectId: project.id } })).toBe(1);
  });

  it("refuses a second script job while one is pending", async () => {
    const { user, project } = await seedProject();
    const cookie = await cookieFor(user.id);
    await POST(req("POST", cookie), ctx({ id: project.id }));
    expect((await POST(req("POST", cookie), ctx({ id: project.id }))).status).toBe(409);
  });
});

describe("PUT /api/projects/[id]/script", () => {
  it("saves edits and resets image/video status only for changed scenes", async () => {
    const { user, project } = await seedProject();
    const [s0, s1] = await seedScenes(project.id, 2, { imageStatus: "done", videoStatus: "done", dialogue: "x" });
    const res = await PUT(
      req("PUT", await cookieFor(user.id), {
        scenes: [
          { id: s0.id, description: s0.description, camera: "c", action: "a", dialogue: "x" },
          { id: s1.id, description: "d mới", camera: "c", action: "a", dialogue: "x" },
        ],
      }),
      ctx({ id: project.id }),
    );
    expect(res.status).toBe(200);
    const after = await db.scene.findMany({ where: { projectId: project.id }, orderBy: { index: "asc" } });
    expect(after[0]).toMatchObject({ imageStatus: "done", videoStatus: "done" });
    expect(after[1]).toMatchObject({ description: "d mới", imageStatus: "idle", videoStatus: "idle" });
  });
});
