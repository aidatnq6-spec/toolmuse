import { db } from "@/lib/db";
import { getOwnedProject, jsonError, notFound, withUser } from "@/lib/http";
import { ProjectConfigSchema } from "@/lib/project/options";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const parsed = ProjectConfigSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Cấu hình không hợp lệ", 400);
    await db.project.update({ where: { id: project.id }, data: { config: parsed.data } });
    return Response.json({ ok: true });
  });
