import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, notFound } from "@/lib/http";
import { withRunner } from "@/lib/build/runner-auth";
import { runningBuildOf } from "@/lib/build/runner-builds";
import { CANCELLED } from "@/lib/build/status";

type Ctx = { params: Promise<{ buildId: string }> };

const Body = z.object({ error: z.string().trim().min(1).max(1000) });

/** The build ended without a video: failed, or stopped because the user asked. */
export const POST = (req: Request, { params }: Ctx) =>
  withRunner(req, async (runner) => {
    const build = await runningBuildOf(runner, (await params).buildId);
    if (!build) return notFound();
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Thiếu lý do lỗi", 400);
    await db.build.update({
      where: { id: build.id },
      data: build.cancelRequested
        ? { status: "cancelled", error: CANCELLED, finishedAt: new Date() }
        : { status: "failed", error: body.data.error, finishedAt: new Date() },
    });
    if (!build.cancelRequested) await db.project.updateMany({ where: { id: build.projectId, status: "rendering" }, data: { status: "draft" } });
    return Response.json({ ok: true });
  });
