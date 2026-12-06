import { db } from "@/lib/db";
import { jsonError, notFound, requireApiKey, withUser } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";

type Ctx = { params: Promise<{ id: string }> };

/** "Thử lại" when the ideas step failed: same set, same photos, ideas written again. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const set = await db.imageSet.findFirst({ where: { id: (await params).id, userId: user.id }, select: { id: true } });
    if (!set) return notFound();
    const noKey = await requireApiKey(user.id);
    if (noKey) return noKey;
    const claimed = await db.imageSet.updateMany({ where: { id: set.id, status: "failed" }, data: { status: "queued", error: null } });
    if (!claimed.count) return jsonError("Bộ ảnh này không cần thử lại", 409);
    const jobId = await enqueue({ userId: user.id, imageSetId: set.id, type: "image_ideas" });
    return Response.json({ jobId });
  });
