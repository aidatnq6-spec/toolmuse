import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { GET } from "@/app/api/projects/[id]/route";
import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { resetDb } from "../helpers/db";
import { ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(resetDb);

const get = async (userId?: string) =>
  new Request("http://localhost/x", { headers: userId ? { cookie: `${SESSION_COOKIE}=${await createSession(userId)}` } : {} });

describe("GET /api/projects/[id]", () => {
  it("marks scene media made on OpenRouter, only once that step is done", async () => {
    const { user, project } = await seedProject();
    const [a, b] = await seedScenes(project.id, 2, { imageStatus: "done", imageKey: "u/x/img.png", videoStatus: "done", videoKey: "u/x/v.mp4" });
    await db.scene.update({ where: { id: a.id }, data: { imageVia: "openrouter", videoVia: "openrouter" } });
    await db.scene.update({ where: { id: b.id }, data: { imageVia: "openrouter", videoStatus: "running", videoVia: "openrouter" } });
    const body = await (await GET(await get(user.id), ctx({ id: project.id }))).json();
    const [sa, sb] = body.scenes;
    expect([sa.imageVia, sa.videoVia]).toEqual(["openrouter", "openrouter"]);
    expect([sb.imageVia, sb.videoVia]).toEqual(["openrouter", undefined]);
  });

  it("returns the full status with signed URLs to the owner", async () => {
    const { user, project } = await seedProject();
    await seedScenes(project.id, 2, { imageStatus: "done", imageKey: "u/x/img.png" });
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/out.mp4", caption: "c", hashtags: ["#a"] } });

    const res = await GET(await get(user.id), ctx({ id: project.id }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.project).toMatchObject({ id: project.id, status: "draft" });
    expect(body.assets).toHaveLength(2);
    expect(body.assets[0].url).toMatch(/^http/);
    expect(body.scenes).toHaveLength(2);
    expect(body.scenes[0].imageUrl).toMatch(/^http/);
    expect(body.scenes[0].videoUrl).toBeUndefined();
    expect(body.renders[0]).toMatchObject({ status: "done", caption: "c", hashtags: ["#a"] });
    expect(body.renders[0].downloadUrl).toMatch(/^http/);
    expect(body.costEstimate.seconds).toBe(4 * 8);
    expect(body.mockMedia).toBe(false);
    expect(JSON.stringify(body)).not.toContain("storageKey");
  });

  it("returns 404 for another user's project", async () => {
    const { project } = await seedProject();
    const other = await seedProject();
    expect((await GET(await get(other.user.id), ctx({ id: project.id }))).status).toBe(404);
  });

  it("returns 401 without a session", async () => {
    const { project } = await seedProject();
    expect((await GET(await get(), ctx({ id: project.id }))).status).toBe(401);
  });

  it("omits the cost estimate while the config is incomplete", async () => {
    const { user, project } = await seedProject();
    await db.project.update({ where: { id: project.id }, data: { config: {} } });
    const body = await (await GET(await get(user.id), ctx({ id: project.id }))).json();
    expect(body.costEstimate).toBeNull();
  });

  it("shows each channel's post, in channel order, and where approval will post", async () => {
    const { user, project } = await seedProject();
    await saveUserKey(user.id, "upk_test_key_123", "uploadpost");
    await db.publishSettings.create({ data: { userId: user.id, profile: "me", platforms: ["tiktok", "youtube"] } });
    const render = await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/out.mp4" } });
    await db.post.create({ data: { renderId: render.id, platform: "youtube", status: "done", url: "https://yt/1", visibility: "public" } });
    await db.post.create({ data: { renderId: render.id, platform: "tiktok", status: "failed", error: "x" } });
    const body = await (await GET(await get(user.id), ctx({ id: project.id }))).json();
    expect(body.renders[0].posts).toEqual([
      expect.objectContaining({ platform: "tiktok", status: "failed", error: "x", url: null, visibility: null }),
      expect.objectContaining({ platform: "youtube", status: "done", url: "https://yt/1", visibility: "public", error: null }),
    ]);
    expect(body.renders[0].publishTargets).toEqual(["tiktok", "youtube"]);
    expect(JSON.stringify(body)).not.toContain("upk_test_key_123");
  });

  it("has no publish targets without Upload-Post", async () => {
    const { user, project } = await seedProject();
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/out.mp4" } });
    const body = await (await GET(await get(user.id), ctx({ id: project.id }))).json();
    expect(body.renders[0]).toMatchObject({ posts: [], publishTargets: [] });
  });

  it("gives each render its own contact sheet, only when both columns are set", async () => {
    const { user, project } = await seedProject();
    const times = Array.from({ length: 20 }, (_, i) => i + 0.5);
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/old.mp4", sheetKey: "u/x/sheet.jpg", sheetLayout: { cols: 5, rows: 4, times } } });
    await new Promise((r) => setTimeout(r, 10));
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/new.mp4" } });
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/half.mp4", sheetKey: "u/x/s2.jpg" } });
    const body = await (await GET(await get(user.id), ctx({ id: project.id }))).json();
    const withSheet = body.renders.filter((r: { sheet?: unknown }) => r.sheet);
    expect(withSheet).toHaveLength(1);
    expect(withSheet[0].sheet.url).toMatch(/^http/);
    expect(withSheet[0].sheet).toMatchObject({ cols: 5, rows: 4 });
    expect(withSheet[0].sheet.times).toHaveLength(20);
  });

  it("flags sheetPending only while a sheet job for a done render is queued or running", async () => {
    const { user, project } = await seedProject();
    const render = await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/out.mp4" } });
    const pending = async () => (await (await GET(await get(user.id), ctx({ id: project.id }))).json()).renders[0].sheetPending;
    expect(await pending()).toBe(false);
    for (const [status, want] of [["queued", true], ["running", true], ["done", false], ["failed", false]] as const) {
      await db.job.deleteMany();
      await db.job.create({ data: { userId: user.id, projectId: project.id, renderId: render.id, type: "render_sheet", status } });
      expect(await pending()).toBe(want);
    }
    // A job whose message was lost must not keep the page polling for hours.
    await db.job.deleteMany();
    await db.job.create({ data: { userId: user.id, projectId: project.id, renderId: render.id, type: "render_sheet", status: "queued", createdAt: new Date(Date.now() - 20 * 60_000) } });
    expect(await pending()).toBe(false);
  });
});
