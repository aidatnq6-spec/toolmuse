import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export const INTERRUPTED = "Bị gián đoạn, vui lòng thử lại";

/**
 * Puts the scene / render / project a failed job was working on into a state the user can retry from.
 * Safe to call more than once and from any failure path (handler error, missing key, crash recovery).
 */
export async function failJobDomain(job: Pick<Job, "type" | "projectId" | "sceneId">, message: string): Promise<void> {
  switch (job.type) {
    case "script": {
      const hasScenes = (await db.scene.count({ where: { projectId: job.projectId } })) > 0;
      await db.project.updateMany({
        where: { id: job.projectId, status: "scripting" },
        data: { status: hasScenes ? "scripted" : "draft" },
      });
      return;
    }
    case "scene_image":
      if (job.sceneId)
        await db.scene.updateMany({
          where: { id: job.sceneId, imageStatus: { in: ["queued", "running"] } },
          data: { imageStatus: "failed", error: message },
        });
      return;
    case "scene_video":
      if (job.sceneId)
        await db.scene.updateMany({
          where: { id: job.sceneId, videoStatus: { in: ["queued", "running"] } },
          data: { videoStatus: "failed", error: message },
        });
      return;
    case "scene_audio":
      if (job.sceneId) await db.scene.updateMany({ where: { id: job.sceneId }, data: { error: message } });
      return;
    case "render":
      await db.render.updateMany({
        where: { projectId: job.projectId, status: { in: ["queued", "running"] } },
        data: { status: "failed", error: message },
      });
      await db.project.updateMany({ where: { id: job.projectId, status: "rendering" }, data: { status: "scripted" } });
      return;
  }
}

/**
 * Fails jobs a dead or stuck worker left behind:
 * - `running` longer than `runningOlderThanMs` (0 at worker start-up: nothing can be running yet),
 * - `queued` longer than `queuedOlderThanMs` (their pg-boss message was lost).
 */
export async function recoverInterruptedJobs(opts: { runningOlderThanMs: number; queuedOlderThanMs?: number }): Promise<number> {
  const now = Date.now();
  const stale = await db.job.findMany({
    where: {
      OR: [
        { status: "running", startedAt: { lte: new Date(now - opts.runningOlderThanMs) } },
        ...(opts.queuedOlderThanMs !== undefined
          ? [{ status: "queued" as const, createdAt: { lte: new Date(now - opts.queuedOlderThanMs) } }]
          : []),
      ],
    },
  });
  for (const job of stale) {
    const res = await db.job.updateMany({
      where: { id: job.id, status: job.status },
      data: { status: "failed", error: INTERRUPTED, finishedAt: new Date() },
    });
    if (res.count) await failJobDomain(job, INTERRUPTED);
  }
  if (stale.length) console.log(`[recovery] failed ${stale.length} interrupted job(s)`);
  return stale.length;
}
