import { db } from "@/lib/db";
import { getUserKey } from "@/lib/apikey";
import { captionRender } from "@/lib/google/caption";
import { googleClient } from "@/lib/google/client";
import { jsonError, notFound, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ renderId: string }> };

/** "Tạo lại caption" for a finished render (synchronous: one short Gemini call). */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const render = await db.render.findFirst({ where: { id: (await params).renderId, project: { userId: user.id } } });
    if (!render) return notFound();
    if (render.status !== "done") return jsonError("Video chưa ghép xong", 409);
    const apiKey = await getUserKey(user.id);
    if (!apiKey) return jsonError("Bạn chưa nhập API key", 400);
    try {
      return Response.json(await captionRender(googleClient(apiKey), render.id));
    } catch (err) {
      return jsonError((err as { userMessage?: string }).userMessage ?? "Không tạo được caption, vui lòng thử lại", 502);
    }
  });
