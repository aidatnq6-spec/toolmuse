import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { releaseProjects } from "@/lib/build/runner-builds";
import { MCP_MAX_MS, MCP_TOO_LONG } from "@/lib/build/status";

export const INTERRUPTED = "Bị gián đoạn, vui lòng thử lại";
/** A publish job may upload for minutes and then poll for 20: the periodic sweep only judges it after this. */
export const PUBLISH_STALE_MS = 35 * 60_000;

/**
 * Puts the scene / render / project a failed job was working on into a state the user can retry from.
 * Safe to call more than once and from any failure path (handler error, missing key, crash recovery).
 */
export async function failJobDomain(job: Pick<Job, "type" | "projectId" | "sceneId" | "postId" | "imageSetId" | "imageId">, message: string): Promise<void> {
  switch (job.type) {
    case "script": {
      if (!job.projectId) return;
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
      if (!job.projectId) return;
      await db.render.updateMany({
        where: { projectId: job.projectId, status: { in: ["queued", "running"] } },
        data: { status: "failed", error: message },
      });
      await db.project.updateMany({ where: { id: job.projectId, status: "rendering" }, data: { status: "scripted" } });
      return;
    case "publish":
      if (job.postId)
        await db.post.updateMany({ where: { id: job.postId, status: { in: ["queued", "running"] } }, data: { status: "failed", error: message } });
      return;
    case "image_ideas":
      if (job.imageSetId)
        await db.imageSet.updateMany({ where: { id: job.imageSetId, status: { in: ["queued", "running"] } }, data: { status: "failed", error: message } });
      return;
    case "image_gen":
    case "image_text":
      if (job.imageId)
        await db.generatedImage.updateMany({ where: { id: job.imageId, status: { in: ["queued", "running"] } }, data: { status: "failed", error: message } });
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
  let handled = 0;
  for (const job of stale) {
    // Start-up (0) fails everything; the periodic sweep gives publish jobs their longer budget.
    if (job.type === "publish" && job.status === "running" && opts.runningOlderThanMs > 0 && job.startedAt && job.startedAt.getTime() > now - PUBLISH_STALE_MS) continue;
    const res = await db.job.updateMany({
      where: { id: job.id, status: job.status },
      data: { status: "failed", error: INTERRUPTED, finishedAt: new Date() },
    });
    if (!res.count) continue;
    handled++;
    // A post Upload-Post already accepted may well go live: keep polling it in a new job rather than invite a second post.
    if (job.type === "publish" && job.postId && (await db.post.findUnique({ where: { id: job.postId }, select: { requestId: true } }))?.requestId)
      await enqueue({ userId: job.userId, projectId: job.projectId ?? undefined, type: "publish", postId: job.postId });
    else await failJobDomain(job, INTERRUPTED);
  }
  if (handled) console.log(`[recovery] failed ${handled} interrupted job(s)`);
  return handled;
}

/** MCP builds have no heartbeat: one still running after MCP_MAX_MS is failed so it never hangs. */
export async function failOverdueMcpBuilds(now = new Date()): Promise<number> {
  const overdue = await db.build.findMany({
    where: { source: "mcp", status: "running", startedAt: { lte: new Date(now.getTime() - MCP_MAX_MS) } },
    select: { id: true, projectId: true },
  });
  if (!overdue.length) return 0;
  const { count } = await db.build.updateMany({
    where: { id: { in: overdue.map((b) => b.id) }, status: "running" },
    data: { status: "failed", error: MCP_TOO_LONG, finishedAt: now },
  });
  await releaseProjects(overdue.map((b) => b.projectId));
  if (count) console.log(`[recovery] failed ${count} overdue MCP build(s)`);
  return count;
}
