import { z } from "zod";
import { db } from "@/lib/db";
import { getOwnedProject, jsonError, notFound, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ globalStyle: z.string().trim().max(2000) });

/** "PHONG CÁCH CHUNG CỦA VIDEO": sent with every image/video request from now on (existing media is kept). */
export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError("Phong cách chung tối đa 2000 ký tự", 400);
    await db.project.update({ where: { id: project.id }, data: { globalStyle: parsed.data.globalStyle } });
    return Response.json({ ok: true });
  });
