import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getUserKey } from "@/lib/apikey";
import { getObject, videoFileName } from "@/lib/storage";
import { postFields } from "@/lib/publish/content";
import { PUBLISH_MSG, UploadPostError, failureMessage, getUploadStatus, isTransient, submitUpload, type UploadStatus } from "@/lib/publish/uploadpost";
import { registerHandler } from "@/worker/runner";

const PRIVACY_REFUSED = "tiktok_privacy_unavailable";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Posts one approved render to one channel through Upload-Post, then polls until it is live.
 * The request id is stored as soon as Upload-Post accepts the video, so a restarted job polls instead of
 * sending again (no duplicate posts). TikTok refusing a public post is retried once as private.
 */
export async function handlePublish(job: Job, opts: { pollMs?: number; timeoutMs?: number } = {}): Promise<void> {
  const pollMs = opts.pollMs ?? 10_000;
  const timeoutMs = opts.timeoutMs ?? 20 * 60_000;
  // Counted from the start, uploads included, so a live job finishes well before the 35-minute recovery sweep.
  const deadline = Date.now() + timeoutMs;
  if (!job.postId) throw new Error("publish job without a post");
  const post = await db.post.update({
    where: { id: job.postId },
    data: { status: "running", error: null },
    include: { render: { include: { project: { select: { title: true } } } } },
  });
  const { render, platform } = post;
  const [apiKey, settings] = await Promise.all([getUserKey(job.userId, "uploadpost"), db.publishSettings.findUnique({ where: { userId: job.userId } })]);
  if (!apiKey || !settings) throw new UploadPostError(PUBLISH_MSG.noKey);

  // A video withdrawn from approval is never sent; one already sent is followed to the end (it may be live).
  if (!post.requestId && render.reviewStatus !== "approved") throw new UploadPostError(PUBLISH_MSG.notApproved);

  let video: Buffer | undefined;
  const send = async (asPrivate: boolean): Promise<string> => {
    if (!render.outputKey) throw new UploadPostError(PUBLISH_MSG.videoGone);
    video ??= await getObject(render.outputKey).catch(() => {
      throw new UploadPostError(PUBLISH_MSG.videoGone);
    });
    const fields = postFields(platform, {
      caption: render.caption,
      hashtags: render.hashtags,
      projectTitle: render.project.title,
      facebookPageId: settings.facebookPageId,
      tiktokPrivate: asPrivate,
    });
    const { requestId } = await submitUpload(apiKey, {
      user: settings.profile,
      platform,
      video,
      fileName: videoFileName(render.project.title),
      fields,
      idempotencyKey: `${post.attempt ? `${post.id}:${post.attempt}` : post.id}${asPrivate ? ":private" : ""}`,
    });
    await db.post.update({ where: { id: post.id }, data: { requestId, visibility: asPrivate ? "private" : "public" } });
    return requestId;
  };
  const canGoPrivate = (code: string | undefined, isPrivate: boolean) => platform === "tiktok" && code === PRIVACY_REFUSED && !isPrivate;

  let isPrivate = post.visibility === "private";
  let requestId = post.requestId;
  if (!requestId) {
    try {
      requestId = await send(false);
    } catch (err) {
      if (!canGoPrivate((err as UploadPostError).code, false)) throw err;
      requestId = await send(true);
      isPrivate = true;
    }
  }

  for (;;) {
    // A blip while asking does not mean the post failed: it may well be live. Keep asking until the deadline.
    const status: UploadStatus = await getUploadStatus(apiKey, requestId).catch((err) => {
      if (isTransient(err)) return { state: "pending" };
      throw err;
    });
    if (status.state === "done") {
      await db.post.update({
        where: { id: post.id },
        data: { status: "done", url: status.url ?? null, visibility: isPrivate ? "private" : "public", postedAt: new Date(), error: null },
      });
      return;
    }
    if (status.state === "failed") {
      if (!canGoPrivate(status.code, isPrivate)) throw new UploadPostError(failureMessage(platform, status.code), status.code);
      requestId = await send(true);
      isPrivate = true;
      continue;
    }
    if (Date.now() >= deadline) throw new UploadPostError(PUBLISH_MSG.timeout);
    await sleep(pollMs);
  }
}

registerHandler("publish", (job) => handlePublish(job));
