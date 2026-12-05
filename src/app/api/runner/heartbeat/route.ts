import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { TemplateInfoSchema } from "@/lib/build/catalog";
import { withRunner } from "@/lib/build/runner-auth";
import { releaseProjects } from "@/lib/build/runner-builds";
import { RESTARTED } from "@/lib/build/status";

const Body = z.object({
  name: z.string().trim().max(100),
  startup: z.boolean().optional(),
  machine: z.object({ claude: z.boolean(), gpu: z.string().max(200).nullable(), resolveRunning: z.boolean() }),
  templates: TemplateInfoSchema.array().max(200),
});

/** The build machine says it is alive, what it has and which templates it offers. On start-up its unfinished builds are failed. */
export const POST = (req: Request) =>
  withRunner(req, async (runner) => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu máy dựng không hợp lệ", 400);
    const { name, startup, machine, templates } = body.data;
    await db.runner.update({ where: { id: runner.id }, data: { name, machine, templates, lastSeenAt: new Date() } });
    if (startup) {
      const dead = await db.build.findMany({ where: { runnerId: runner.id, status: "running" }, select: { id: true, projectId: true } });
      await db.build.updateMany({
        where: { id: { in: dead.map((b) => b.id) }, status: "running" },
        data: { status: "failed", error: RESTARTED, finishedAt: new Date() },
      });
      await releaseProjects(dead.map((b) => b.projectId));
    }
    return Response.json({ ok: true });
  });
