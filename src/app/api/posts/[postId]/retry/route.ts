import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { jsonError, notFound, withUser } from "@/lib/http";
import { PUBLISH_MSG } from "@/lib/publish/uploadpost";

type Ctx = { params: Promise<{ postId: string }> };

/** "Thử lại" on one channel: only a failed post of an approved video, sent again (new Upload-Post request). */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const post = await db.post.findFirst({
      where: { id: (await params).postId, render: { project: { userId: user.id } } },
      include: { render: { select: { projectId: true, reviewStatus: true } } },
    });
    if (!post) return notFound();
    if (post.render.reviewStatus !== "approved") return jsonError(PUBLISH_MSG.notApproved, 409);
    // A new Idempotency-Key only when Upload-Post had answered the last try; after a crash before its answer,
    // the same key lets Upload-Post recognise a video it may already have.
    const { count } = await db.post.updateMany({
      where: { id: post.id, status: "failed" },
      data: { status: "queued", error: null, requestId: null, url: null, visibility: null, postedAt: null, ...(post.requestId ? { attempt: { increment: 1 } } : {}) },
    });
    if (!count) return jsonError("Bài này không ở trạng thái lỗi", 409);
    await enqueue({ userId: user.id, projectId: post.render.projectId, type: "publish", postId: post.id });
    return Response.json({ ok: true });
  });
