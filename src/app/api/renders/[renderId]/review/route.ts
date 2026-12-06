import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, notFound, withUser } from "@/lib/http";
import { startPublishing } from "@/lib/publish/start";

type Ctx = { params: Promise<{ renderId: string }> };

const BodySchema = z.object({
  status: z.enum(["pending", "approved", "changes_requested"]),
  note: z.string().trim().max(1000).optional(),
});

/** Sign-off on a finished video: approve it (which posts it to the connected channels), or send it back with what to fix. */
export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const render = await db.render.findFirst({ where: { id: (await params).renderId, project: { userId: user.id } } });
    if (!render) return notFound();
    if (render.status !== "done") return jsonError("Video chưa ghép xong", 409);
    const body = BodySchema.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu duyệt không hợp lệ", 400);
    const { status, note } = body.data;
    if (status === "changes_requested" && !note) return jsonError("Hãy ghi rõ cần sửa gì", 400);

    const updated = await db.render.update({
      where: { id: render.id },
      data: { reviewStatus: status, reviewNote: note || null, reviewedAt: status === "pending" ? null : new Date() },
    });
    // Approval is the go-ahead to post: each connected channel gets the video once.
    const posting = status === "approved" ? await startPublishing(render, user.id) : 0;
    return Response.json({ reviewStatus: updated.reviewStatus, reviewNote: updated.reviewNote, reviewedAt: updated.reviewedAt, posting });
  });
