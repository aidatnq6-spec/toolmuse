import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

const { submitUpload, getUploadStatus } = vi.hoisted(() => ({ submitUpload: vi.fn(), getUploadStatus: vi.fn() }));
vi.mock("@/lib/publish/uploadpost", async (orig) => ({ ...(await orig<object>()), submitUpload, getUploadStatus }));

import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { putObject } from "@/lib/storage";
import { stopQueue } from "@/lib/jobs/queue";
import { handlePublish } from "@/worker/handlers/publish";
import { runJob } from "@/worker/runner";
import { recoverInterruptedJobs } from "@/worker/recovery";
import { PUBLISH_MSG, UploadPostError } from "@/lib/publish/uploadpost";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import "@/worker/registry";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(async () => {
  await resetDb();
  submitUpload.mockReset();
  getUploadStatus.mockReset();
});

const FAST = { pollMs: 1, timeoutMs: 5_000 };

/** User with an Upload-Post key and profile but no Google key, a done render with its MP4 in S3, one post + job. */
async function seed(opts: { platform?: "tiktok" | "facebook" | "youtube"; outputKey?: string | null; withKey?: boolean; requestId?: string; jobStatus?: "queued" | "running"; reviewStatus?: "approved" | "pending" | "changes_requested"; attempt?: number; startedMinutesAgo?: number } = {}) {
  const user = await db.user.create({ data: { email: `p${Date.now()}${Math.random()}@b.vn`, passwordHash: "x" } });
  if (opts.withKey !== false) {
    await saveUserKey(user.id, "upk_test_key_123", "uploadpost");
    await db.publishSettings.create({ data: { userId: user.id, profile: "me", facebookPageId: "42", platforms: ["tiktok", "facebook", "youtube"] } });
  }
  const project = await db.project.create({ data: { userId: user.id, title: "Dự án hay", config: {} } });
  const outputKey = opts.outputKey === undefined ? `u/${user.id}/p/${project.id}/out.mp4` : opts.outputKey;
  if (outputKey) await putObject(outputKey, Buffer.from("fake-mp4"), "video/mp4");
  const render = await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey, caption: "Xin chào", hashtags: ["muse"], reviewStatus: opts.reviewStatus ?? "approved" } });
  const post = await db.post.create({ data: { renderId: render.id, platform: opts.platform ?? "tiktok", requestId: opts.requestId, attempt: opts.attempt ?? 0 } });
  const job = await db.job.create({
    data: { userId: user.id, projectId: project.id, type: "publish", postId: post.id, status: opts.jobStatus ?? "queued", startedAt: opts.jobStatus === "running" ? new Date(opts.startedMinutesAgo === undefined ? 0 : Date.now() - opts.startedMinutesAgo * 60_000) : null },
  });
  return { user, project, render, post, job };
}

const postOf = (id: string) => db.post.findUniqueOrThrow({ where: { id } });

describe("publish handler", () => {
  it("sends the video once, then records the post link", async () => {
    const { post, job } = await seed();
    submitUpload.mockResolvedValue({ requestId: "r1" });
    getUploadStatus.mockResolvedValueOnce({ state: "pending" }).mockResolvedValue({ state: "done", url: "https://tiktok/1" });
    await handlePublish(job, FAST);
    expect(submitUpload).toHaveBeenCalledTimes(1);
    const [key, input] = submitUpload.mock.calls[0];
    expect(key).toBe("upk_test_key_123");
    expect(input).toMatchObject({ user: "me", platform: "tiktok", idempotencyKey: post.id, fileName: "Dự án hay.mp4" });
    expect(input.video.toString()).toBe("fake-mp4");
    expect(input.fields).toMatchObject({ privacy_level: "PUBLIC_TO_EVERYONE", title: "Xin chào\n\n#muse" });
    expect(await postOf(post.id)).toMatchObject({ status: "done", url: "https://tiktok/1", visibility: "public", requestId: "r1", error: null });
    expect((await postOf(post.id)).postedAt).toBeInstanceOf(Date);
  });

  it("passes the Fanpage id to Facebook", async () => {
    const { job } = await seed({ platform: "facebook" });
    submitUpload.mockResolvedValue({ requestId: "r1" });
    getUploadStatus.mockResolvedValue({ state: "done", url: "https://fb/1" });
    await handlePublish(job, FAST);
    expect(submitUpload.mock.calls[0][1].fields).toMatchObject({ facebook_page_id: "42", facebook_media_type: "REELS" });
  });

  it("with a request already sent, only polls", async () => {
    const { post, job } = await seed({ requestId: "r9" });
    getUploadStatus.mockResolvedValue({ state: "done", url: "https://tiktok/9" });
    await handlePublish(job, FAST);
    expect(submitUpload).not.toHaveBeenCalled();
    expect(getUploadStatus).toHaveBeenCalledWith("upk_test_key_123", "r9");
    expect(await postOf(post.id)).toMatchObject({ status: "done", url: "https://tiktok/9" });
  });

  it("falls back to a private TikTok post when public is refused at submit", async () => {
    const { post, job } = await seed();
    submitUpload.mockRejectedValueOnce(new UploadPostError("x", "tiktok_privacy_unavailable")).mockResolvedValue({ requestId: "r2" });
    getUploadStatus.mockResolvedValue({ state: "done", url: "https://tiktok/2" });
    await handlePublish(job, FAST);
    expect(submitUpload).toHaveBeenCalledTimes(2);
    expect(submitUpload.mock.calls[1][1]).toMatchObject({ idempotencyKey: `${post.id}:private`, fields: { privacy_level: "SELF_ONLY" } });
    expect(await postOf(post.id)).toMatchObject({ status: "done", visibility: "private", requestId: "r2" });
  });

  it("falls back to private when public is refused while processing", async () => {
    const { post, job } = await seed();
    submitUpload.mockResolvedValueOnce({ requestId: "r1" }).mockResolvedValueOnce({ requestId: "r2" });
    getUploadStatus.mockResolvedValueOnce({ state: "failed", code: "tiktok_privacy_unavailable" }).mockResolvedValue({ state: "done", url: "https://tiktok/2" });
    await handlePublish(job, FAST);
    expect(submitUpload).toHaveBeenCalledTimes(2);
    expect(await postOf(post.id)).toMatchObject({ status: "done", visibility: "private" });
  });

  it("a failed upload fails the post with a Vietnamese message and is not retried", async () => {
    const { post, job } = await seed({ platform: "youtube" });
    submitUpload.mockResolvedValue({ requestId: "r1" });
    getUploadStatus.mockResolvedValue({ state: "failed", code: "upload_error", message: "raw provider text" });
    expect(await runJob(job.id)).toBe("failed");
    expect(submitUpload).toHaveBeenCalledTimes(1);
    expect(await postOf(post.id)).toMatchObject({ status: "failed", error: PUBLISH_MSG.failed("youtube") });
    expect(await db.job.count({ where: { postId: post.id } })).toBe(1);
  });

  it("a video that is gone fails the post", async () => {
    const { post, job } = await seed({ outputKey: null });
    expect(await runJob(job.id)).toBe("failed");
    expect(await postOf(post.id)).toMatchObject({ status: "failed", error: "Video đã hết hạn lưu trữ, hãy ghép lại." });
  });

  it("without an Upload-Post key it fails with that, not a Google key error", async () => {
    const { post, job } = await seed({ withKey: false });
    expect(await runJob(job.id)).toBe("failed");
    expect(await postOf(post.id)).toMatchObject({ status: "failed", error: "Bạn chưa nhập khóa Upload-Post" });
  });

  it("gives up after the timeout", async () => {
    const { job } = await seed();
    submitUpload.mockResolvedValue({ requestId: "r1" });
    getUploadStatus.mockResolvedValue({ state: "pending" });
    await expect(handlePublish(job, { pollMs: 1, timeoutMs: 5 })).rejects.toThrow(PUBLISH_MSG.timeout);
  });
});

describe("publish handler: network and review safety", () => {
  it("keeps polling through a network error or 5xx on the status call", async () => {
    const { post, job } = await seed();
    submitUpload.mockResolvedValue({ requestId: "r1" });
    getUploadStatus
      .mockRejectedValueOnce(Object.assign(new UploadPostError("x"), { status: 502 }))
      .mockRejectedValueOnce(new UploadPostError("x"))
      .mockRejectedValueOnce(Object.assign(new UploadPostError("x"), { status: 429 }))
      .mockResolvedValue({ state: "done", url: "https://tiktok/1" });
    await handlePublish(job, FAST);
    expect(submitUpload).toHaveBeenCalledTimes(1);
    expect(await postOf(post.id)).toMatchObject({ status: "done", url: "https://tiktok/1" });
  });

  it("stops on a bad key while polling", async () => {
    const { job } = await seed();
    submitUpload.mockResolvedValue({ requestId: "r1" });
    getUploadStatus.mockRejectedValue(Object.assign(new UploadPostError(PUBLISH_MSG.badKey), { status: 401 }));
    await expect(handlePublish(job, FAST)).rejects.toThrow(PUBLISH_MSG.badKey);
  });

  it("a retried post gets a fresh idempotency key", async () => {
    const { post, job } = await seed({ attempt: 2 });
    submitUpload.mockResolvedValue({ requestId: "r1" });
    getUploadStatus.mockResolvedValue({ state: "done", url: "u" });
    await handlePublish(job, FAST);
    expect(submitUpload.mock.calls[0][1].idempotencyKey).toBe(`${post.id}:2`);
  });

  it("does not send a video that is no longer approved", async () => {
    const { post, job } = await seed({ reviewStatus: "changes_requested" });
    expect(await runJob(job.id)).toBe("failed");
    expect(submitUpload).not.toHaveBeenCalled();
    expect(await postOf(post.id)).toMatchObject({ status: "failed", error: PUBLISH_MSG.notApproved });
  });

  it("still finishes a post already sent even if approval was withdrawn", async () => {
    const { post, job } = await seed({ reviewStatus: "pending", requestId: "r1" });
    getUploadStatus.mockResolvedValue({ state: "done", url: "u" });
    await handlePublish(job, FAST);
    expect(await postOf(post.id)).toMatchObject({ status: "done" });
  });
});

describe("recovery of publish jobs", () => {
  it("resumes a post whose video was already sent instead of failing it", async () => {
    const { post, job } = await seed({ requestId: "r1", jobStatus: "running" });
    await db.post.update({ where: { id: post.id }, data: { status: "running" } });
    await recoverInterruptedJobs({ runningOlderThanMs: 0 });
    expect(await db.job.findUniqueOrThrow({ where: { id: job.id } })).toMatchObject({ status: "failed" });
    expect(await postOf(post.id)).toMatchObject({ status: "running", requestId: "r1" });
    expect(await db.job.count({ where: { postId: post.id, status: "queued" } })).toBe(1);
  });

  it("the periodic sweep leaves a publish job running for under 35 minutes alone", async () => {
    const { post, job } = await seed({ jobStatus: "running", startedMinutesAgo: 30 });
    await db.post.update({ where: { id: post.id }, data: { status: "running" } });
    await recoverInterruptedJobs({ runningOlderThanMs: 25 * 60_000 });
    expect(await db.job.findUniqueOrThrow({ where: { id: job.id } })).toMatchObject({ status: "running" });
    expect(await postOf(post.id)).toMatchObject({ status: "running" });
  });

  it("the periodic sweep fails a publish job running for over 35 minutes", async () => {
    const { post } = await seed({ jobStatus: "running", startedMinutesAgo: 40 });
    await recoverInterruptedJobs({ runningOlderThanMs: 25 * 60_000 });
    expect(await postOf(post.id)).toMatchObject({ status: "failed" });
  });

  it("fails a post that never got sent", async () => {
    const { post } = await seed({ jobStatus: "running" });
    await db.post.update({ where: { id: post.id }, data: { status: "running" } });
    await recoverInterruptedJobs({ runningOlderThanMs: 0 });
    expect(await postOf(post.id)).toMatchObject({ status: "failed", error: "Bị gián đoạn, vui lòng thử lại" });
    expect(await db.job.count({ where: { postId: post.id, status: "queued" } })).toBe(0);
  });
});
