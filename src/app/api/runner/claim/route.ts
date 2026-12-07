import { brandHandoff } from "@/lib/brand/handoff";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { TemplateInfoSchema } from "@/lib/build/catalog";
import { withRunner } from "@/lib/build/runner-auth";

/** Gives the build machine its owner's oldest waiting build. One at a time per machine. */
export const POST = (req: Request) =>
  withRunner(req, async (runner) => {
    if (await db.build.count({ where: { runnerId: runner.id, status: "running" } })) return jsonError("Máy dựng đang bận", 409);
    const templates = TemplateInfoSchema.array().safeParse(runner.templates);
    const waiting = await db.build.findMany({ where: { userId: runner.userId, status: "queued" }, orderBy: { createdAt: "asc" }, take: 5 });
    for (const b of waiting) {
      const { count } = await db.build.updateMany({
        where: { id: b.id, status: "queued" },
        data: { status: "running", runnerId: runner.id, startedAt: new Date() },
      });
      if (!count) continue; // taken or cancelled meanwhile
      const template = templates.success ? templates.data.find((t) => t.id === b.templateId) : undefined;
      // The build is already running: a brand lookup problem must never strand it behind a 500.
      let brand: Awaited<ReturnType<typeof brandHandoff>> = null;
      try {
        const project = await db.project.findUnique({ where: { id: b.projectId }, select: { brandKitId: true } });
        brand = await brandHandoff(project?.brandKitId ?? null, runner.userId, env.MUSE_PUBLIC_URL ?? new URL(req.url).origin);
      } catch (e) {
        console.warn("[brand] handoff failed:", e instanceof Error ? e.message : e);
      }
      return Response.json({
        build: { id: b.id, projectId: b.projectId, templateId: b.templateId, starterPrompt: template?.starterPrompt ?? `/${b.templateId}`, input: b.input, brand },
      });
    }
    return new Response(null, { status: 204 });
  });
