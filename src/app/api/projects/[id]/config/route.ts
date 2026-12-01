import { db } from "@/lib/db";
import { getOwnedProject, jsonError, notFound, withUser } from "@/lib/http";
import { ProjectConfigDraftSchema, ProjectConfigSchema } from "@/lib/project/options";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Save the project config. `?draft=1` (Studio autosave) accepts any subset of valid fields and merges it
 * into what is stored; without it the full config must be valid.
 */
export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const body = await req.json().catch(() => null);

    if (new URL(req.url).searchParams.get("draft") === "1") {
      const draft = ProjectConfigDraftSchema.safeParse(body);
      if (!draft.success) return jsonError(draft.error.issues[0]?.message ?? "Cấu hình không hợp lệ", 400);
      const merged = { ...((project.config ?? {}) as Record<string, unknown>), ...draft.data };
      await db.project.update({ where: { id: project.id }, data: { config: merged } });
      return Response.json({ ok: true, valid: ProjectConfigSchema.safeParse(merged).success });
    }

    const parsed = ProjectConfigSchema.safeParse(body);
    if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Cấu hình không hợp lệ", 400);
    await db.project.update({ where: { id: project.id }, data: { config: parsed.data } });
    return Response.json({ ok: true, valid: true });
  });
