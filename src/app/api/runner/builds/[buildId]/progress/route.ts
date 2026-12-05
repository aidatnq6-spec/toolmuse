import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, notFound } from "@/lib/http";
import { withRunner } from "@/lib/build/runner-auth";
import { runningBuildOf } from "@/lib/build/runner-builds";
import { appendLog } from "@/lib/build/status";

type Ctx = { params: Promise<{ buildId: string }> };

const Body = z.object({ step: z.string().trim().max(200).optional(), log: z.array(z.string()).max(1000).optional() });

/** Step and new log lines from the build machine. The answer tells it whether the user asked to stop. */
export const POST = (req: Request, { params }: Ctx) =>
  withRunner(req, async (runner) => {
    const build = await runningBuildOf(runner, (await params).buildId);
    if (!build) return notFound();
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu tiến độ không hợp lệ", 400);
    const { step, log } = body.data;
    await db.build.update({
      where: { id: build.id },
      data: { ...(step ? { step } : {}), ...(log?.length ? { log: appendLog(build.log, log) } : {}) },
    });
    await db.runner.update({ where: { id: runner.id }, data: { lastSeenAt: new Date() } });
    return Response.json({ cancel: build.cancelRequested });
  });
