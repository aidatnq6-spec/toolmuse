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
});
