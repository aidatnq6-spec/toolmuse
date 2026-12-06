import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { PUT } from "@/app/api/renders/[renderId]/review/route";
import { POST as retry } from "@/app/api/posts/[postId]/retry/route";
import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { stopQueue } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";
import { ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { seedProject } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(resetDb);

const call = async (userId: string, method: string, body?: unknown) =>
  new Request("http://localhost/x", {
    method,
    headers: { cookie: `${SESSION_COOKIE}=${await createSession(userId)}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function seed(opts: { publish?: boolean; outputKey?: string | null } = {}) {
  const { user, project } = await seedProject({ withAssets: false });
  if (opts.publish !== false) {
    await saveUserKey(user.id, "upk_test_key_123", "uploadpost");
    await db.publishSettings.create({ data: { userId: user.id, profile: "me", platforms: ["tiktok", "facebook", "youtube"] } });
  }
  const render = await db.render.create({
    data: { projectId: project.id, settings: {}, status: "done", outputKey: opts.outputKey === undefined ? "u/x/out.mp4" : opts.outputKey },
  });
  return { user, project, render };
}

const approve = async (userId: string, renderId: string) => PUT(await call(userId, "PUT", { status: "approved" }), ctx({ renderId }));

describe("approving starts posting", () => {
  it("queues one post and one publish job per connected channel", async () => {
    const { user, render } = await seed();
    const res = await approve(user.id, render.id);
    expect(res.status).toBe(200);
    expect((await res.json()).posting).toBe(3);
    const posts = await db.post.findMany({ where: { renderId: render.id }, include: { jobs: true } });
    expect(posts.map((p) => p.platform).sort()).toEqual(["facebook", "tiktok", "youtube"]);
    for (const p of posts) {
      expect(p.status).toBe("queued");
      expect(p.jobs).toHaveLength(1);
      expect(p.jobs[0]).toMatchObject({ type: "publish", status: "queued", userId: user.id });
    }
  });

  it("approving again does not post again", async () => {
    const { user, render } = await seed();
    await approve(user.id, render.id);
    await PUT(await call(user.id, "PUT", { status: "pending" }), ctx({ renderId: render.id }));
    expect((await (await approve(user.id, render.id)).json()).posting).toBe(0);
    expect(await db.post.count()).toBe(3);
    expect(await db.job.count({ where: { type: "publish" } })).toBe(3);
  });

  it("two approvals at once still make one post per channel", async () => {
    const { user, render } = await seed();
    await Promise.all([approve(user.id, render.id), approve(user.id, render.id)]);
    expect(await db.post.count()).toBe(3);
    expect(await db.job.count({ where: { type: "publish" } })).toBe(3);
  });

  it("without Upload-Post set up, approval works and posts nothing", async () => {
    const { user, render } = await seed({ publish: false });
    const res = await approve(user.id, render.id);
    expect(res.status).toBe(200);
    expect((await res.json()).posting).toBe(0);
    expect(await db.post.count()).toBe(0);
  });

  it("posts nothing when the video file is gone", async () => {
    const { user, render } = await seed({ outputKey: null });
    expect((await (await approve(user.id, render.id)).json()).posting).toBe(0);
    expect(await db.post.count()).toBe(0);
  });

  it("asking for changes posts nothing", async () => {
    const { user, render } = await seed();
    await PUT(await call(user.id, "PUT", { status: "changes_requested", note: "Sửa cảnh 2" }), ctx({ renderId: render.id }));
    expect(await db.post.count()).toBe(0);
  });
});

describe("POST /api/posts/[postId]/retry", () => {
  it("re-queues a failed post with a new job", async () => {
    const { user, render } = await seed();
    await approve(user.id, render.id);
    const post = await db.post.findFirstOrThrow({ where: { platform: "tiktok" } });
    await db.post.update({ where: { id: post.id }, data: { status: "failed", error: "x", requestId: "r1" } });
    const res = await retry(await call(user.id, "POST"), ctx({ postId: post.id }));
    expect(res.status).toBe(200);
    expect(await db.post.findUniqueOrThrow({ where: { id: post.id } })).toMatchObject({ status: "queued", error: null, requestId: null, url: null, visibility: null });
    expect(await db.job.count({ where: { postId: post.id } })).toBe(2);
  });

  it("refuses a post that did not fail", async () => {
    const { user, render } = await seed();
    await approve(user.id, render.id);
    const post = await db.post.findFirstOrThrow({ where: { platform: "youtube" } });
    await db.post.update({ where: { id: post.id }, data: { status: "done" } });
    const res = await retry(await call(user.id, "POST"), ctx({ postId: post.id }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Bài này không ở trạng thái lỗi");
  });

  it("hides another user's post", async () => {
    const { user, render } = await seed();
    await approve(user.id, render.id);
    const post = await db.post.findFirstOrThrow();
    const other = await seedProject({ withAssets: false });
    expect((await retry(await call(other.user.id, "POST"), ctx({ postId: post.id }))).status).toBe(404);
  });
  it("bumps the attempt only when Upload-Post had answered the last try", async () => {
    const { user, render } = await seed();
    await approve(user.id, render.id);
    const [a, b] = await db.post.findMany({ where: { platform: { in: ["tiktok", "youtube"] } }, orderBy: { platform: "asc" } });
    await db.post.update({ where: { id: a.id }, data: { status: "failed", requestId: "r1" } });
    await db.post.update({ where: { id: b.id }, data: { status: "failed", requestId: null } });
    await retry(await call(user.id, "POST"), ctx({ postId: a.id }));
    await retry(await call(user.id, "POST"), ctx({ postId: b.id }));
    expect((await db.post.findUniqueOrThrow({ where: { id: a.id } })).attempt).toBe(1);
    expect((await db.post.findUniqueOrThrow({ where: { id: b.id } })).attempt).toBe(0);
  });

  it("refuses to retry a video that is no longer approved", async () => {
    const { user, render } = await seed();
    await approve(user.id, render.id);
    const post = await db.post.findFirstOrThrow();
    await db.post.update({ where: { id: post.id }, data: { status: "failed" } });
    await PUT(await call(user.id, "PUT", { status: "changes_requested", note: "Sửa" }), ctx({ renderId: render.id }));
    const res = await retry(await call(user.id, "POST"), ctx({ postId: post.id }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Video chưa được duyệt nên không đăng");
    expect(await db.post.findUniqueOrThrow({ where: { id: post.id } })).toMatchObject({ status: "failed" });
  });
});
