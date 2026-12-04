import { db } from "@/lib/db";
import { notFound, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const res = await db.userPreset.deleteMany({ where: { id: (await params).id, userId: user.id } });
    return res.count ? Response.json({ ok: true }) : notFound();
  });
