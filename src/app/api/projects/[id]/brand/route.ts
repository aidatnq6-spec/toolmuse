import { z } from "zod";
import { db } from "@/lib/db";
import { resolveKitChoice } from "@/lib/brand/kits";
import { brandError } from "@/lib/brand/respond";
import { getOwnedProject, jsonError, notFound, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ brandKitId: z.string().nullable() });

/** Chooses the project's brand kit (or none) for its merged video. */
export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu không hợp lệ", 400);
    try {
      const brandKitId = await resolveKitChoice(user.id, body.data.brandKitId);
      await db.project.update({ where: { id: project.id }, data: { brandKitId } });
      return Response.json({ ok: true });
    } catch (e) {
      return brandError(e);
    }
  });
