import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, notFound, withUser } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";
import { HEADLINE_MAX, SUBLINE_MAX } from "@/lib/images/purposes";
import { IMAGE_BUSY, getOwnedImage } from "@/lib/images/status";

type Ctx = { params: Promise<{ imageId: string }> };

const blankToNull = (v: string | null) => (v && v.trim() ? v.trim() : null);
const Body = z.object({
  headline: z.string().max(HEADLINE_MAX, `Dòng chữ chính tối đa ${HEADLINE_MAX} ký tự`).nullable().transform(blankToNull),
  subline: z.string().max(SUBLINE_MAX, `Lời kêu gọi tối đa ${SUBLINE_MAX} ký tự`).nullable().transform(blankToNull),
  textPosition: z.enum(["tren", "giua", "duoi"]).optional(),
});

/** "Cập nhật chữ": saves the text and re-runs only the text step on the stored drawing (no Google call). */
export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const image = await getOwnedImage(user.id, (await params).imageId);
    if (!image) return notFound();
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Dữ liệu không hợp lệ", 400);
    if (!image.baseKey) return jsonError("Ảnh chưa tạo xong, chưa sửa chữ được", 409);
    const { headline, subline, textPosition } = body.data;
    const claimed = await db.generatedImage.updateMany({
      where: { id: image.id, status: { notIn: ["queued", "running"] } },
      data: { headline, subline, ...(textPosition ? { textPosition } : {}), status: "queued", error: null },
    });
    if (!claimed.count) return jsonError(IMAGE_BUSY, 409);
    await db.imageSet.update({ where: { id: image.setId }, data: { updatedAt: new Date() } });
    const jobId = await enqueue({ userId: user.id, imageSetId: image.setId, imageId: image.id, type: "image_text" });
    return Response.json({ jobId });
  });
