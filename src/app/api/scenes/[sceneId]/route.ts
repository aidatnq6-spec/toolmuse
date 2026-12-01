import { z } from "zod";
import { db } from "@/lib/db";
import { getOwnedScene, jsonError, notFound, sceneMediaBusy, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ sceneId: string }> };
const Body = z.object({
  title: z.string().trim().max(120).optional(),
  hasProduct: z.boolean().optional(),
  muteOnMerge: z.boolean().optional(),
});

/** Scene title and the "Có sản phẩm" / "Tắt tiếng khi ghép" checkboxes. */
export const PATCH = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const scene = await getOwnedScene(user.id, (await params).sceneId);
    if (!scene) return notFound();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError("Dữ liệu không hợp lệ", 400);
    const { title, hasProduct, muteOnMerge } = parsed.data;
    // Changing "Có sản phẩm" changes what the image should show, so image and video must be made again.
    const productChanged = hasProduct !== undefined && hasProduct !== scene.hasProduct;
    if (productChanged && (await sceneMediaBusy(scene))) return jsonError("Cảnh này đang được tạo hoặc đang ghép phim, vui lòng đợi", 409);
    await db.scene.update({
      where: { id: scene.id },
      data: {
        ...(title !== undefined ? { title } : {}),
        ...(muteOnMerge !== undefined ? { muteOnMerge } : {}),
        ...(productChanged ? { hasProduct, imageStatus: "idle" as const, videoStatus: "idle" as const, error: null } : {}),
      },
    });
    return Response.json({ ok: true });
  });
