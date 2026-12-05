import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, notFound, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ templateId: string }> };

const Body = z.object({ hidden: z.boolean() });

/** Show or hide one template on Tạo Video › Mẫu dựng. */
export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu không hợp lệ", 400);
    const runner = await db.runner.findUnique({ where: { userId: user.id } });
    if (!runner) return notFound();
    const id = (await params).templateId;
    const rest = runner.hiddenTemplates.filter((t) => t !== id);
    await db.runner.update({ where: { id: runner.id }, data: { hiddenTemplates: body.data.hidden ? [...rest, id] : rest } });
    return Response.json({ hidden: body.data.hidden });
  });
