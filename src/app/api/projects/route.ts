import { z } from "zod";
import { db } from "@/lib/db";
import { resolveKitChoice } from "@/lib/brand/kits";
import { brandError } from "@/lib/brand/respond";
import { withUser } from "@/lib/http";

const Body = z.object({ title: z.string().trim().max(120).optional(), brandKitId: z.string().nullable().optional() });

export const GET = (req: Request) =>
  withUser(req, async (user) => {
    const projects = await db.project.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, status: true, createdAt: true, updatedAt: true },
    });
    return Response.json({ projects });
  });

export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const body = Body.safeParse(await req.json().catch(() => ({})));
    const title = (body.success && body.data.title) || `Video ${new Date().toLocaleDateString("vi-VN")}`;
    try {
      const brandKitId = await resolveKitChoice(user.id, body.success ? body.data.brandKitId : undefined);
      const project = await db.project.create({ data: { userId: user.id, title, config: {}, brandKitId } });
      return Response.json({ id: project.id });
    } catch (e) {
      return brandError(e);
    }
  });
