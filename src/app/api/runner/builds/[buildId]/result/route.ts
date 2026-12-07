import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { jsonError, notFound } from "@/lib/http";
import { withRunner } from "@/lib/build/runner-auth";
import { runningBuildOf } from "@/lib/build/runner-builds";
import { enqueueRenderSheet } from "@/lib/jobs/render-sheet";
import { projectKey, putObject } from "@/lib/storage";

type Ctx = { params: Promise<{ buildId: string }> };

const MAX_BYTES = 2 * 1024 ** 3;

/** The finished MP4 from the build machine: stored as a done render waiting for the user's review. */
export const POST = (req: Request, { params }: Ctx) =>
  withRunner(req, async (runner) => {
    const build = await runningBuildOf(runner, (await params).buildId);
    if (!build) return notFound();
    const form = await req.formData().catch(() => null);
    const file = form?.get("video");
    if (!(file instanceof File) || file.type !== "video/mp4") return jsonError("Chỉ nhận video MP4", 400);
    if (file.size > MAX_BYTES) return jsonError("Video quá 2 GB", 400);

    const outputKey = projectKey(build.userId, build.projectId, `builds/${build.id}/${randomUUID()}.mp4`);
    await putObject(outputKey, Buffer.from(await file.arrayBuffer()), "video/mp4");
    const render = await db.render.create({
      data: { projectId: build.projectId, status: "done", outputKey, progress: 100, settings: { buildId: build.id, templateId: build.templateId } },
    });
    await db.build.update({ where: { id: build.id }, data: { status: "done", renderId: render.id, finishedAt: new Date() } });
    await db.project.update({ where: { id: build.projectId }, data: { status: "done" } });
    await enqueueRenderSheet(render, build.userId);
    return Response.json({ ok: true });
  });
