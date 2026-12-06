import { db } from "@/lib/db";
import { jsonError, notFound, requireApiKey, withUser } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";
import { IMAGE_BUSY, getOwnedImage } from "@/lib/images/status";

type Ctx = { params: Promise<{ imageId: string }> };

/** "Tạo lại" one image: same idea, same (possibly edited) text, a new drawing. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const image = await getOwnedImage(user.id, (await params).imageId);
    if (!image) return notFound();
    const noKey = await requireApiKey(user.id);
    if (noKey) return noKey;
    const claimed = await db.generatedImage.updateMany({
      where: { id: image.id, status: { notIn: ["queued", "running"] } },
      data: { status: "queued", error: null },
    });
    if (!claimed.count) return jsonError(IMAGE_BUSY, 409);
    await db.imageSet.update({ where: { id: image.setId }, data: { updatedAt: new Date() } });
    const jobId = await enqueue({ userId: user.id, imageSetId: image.setId, imageId: image.id, type: "image_gen" });
    return Response.json({ jobId });
  });
