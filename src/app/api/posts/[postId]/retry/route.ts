import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { jsonError, notFound, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ postId: string }> };

/** "Thử lại" on one channel: only a failed post, sent again from scratch (new Upload-Post request). */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const post = await db.post.findFirst({
      where: { id: (await params).postId, render: { project: { userId: user.id } } },
      include: { render: { select: { projectId: true } } },
    });
    if (!post) return notFound();
    const { count } = await db.post.updateMany({
      where: { id: post.id, status: "failed" },
      data: { status: "queued", error: null, requestId: null, url: null, visibility: null, postedAt: null },
    });
    if (!count) return jsonError("Bài này không ở trạng thái lỗi", 409);
    await enqueue({ userId: user.id, projectId: post.render.projectId, type: "publish", postId: post.id });
    return Response.json({ ok: true });
  });
