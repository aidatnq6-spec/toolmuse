import { createWriteStream, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { makeSheet } from "@/lib/media/sheet";
import { deleteObject, objectStream, projectKey, putObject } from "@/lib/storage";
import { registerHandler } from "@/worker/runner";

/**
 * Builds the 20-frame contact sheet of a finished render. Any failure only fails this job: the render stays done
 * and the UI simply shows no sheet.
 */
export async function handleRenderSheet(job: Job): Promise<void> {
  if (!job.renderId) throw new Error(`render_sheet job ${job.id} has no render`);
  const render = await db.render.findUnique({ where: { id: job.renderId }, include: { project: { select: { userId: true } } } });
  // Deleted (or its project deleted) before the job ran, or never had a video: nothing to do.
  if (!render || !render.outputKey) return;

  const dir = mkdtempSync(join(tmpdir(), "muse-sheet-"));
  try {
    const video = join(dir, "video.mp4");
    // Streamed: a Mẫu dựng upload can be up to 2 GB.
    await pipeline(objectStream(render.outputKey), createWriteStream(video));
    const out = join(dir, "sheet.jpg");
    const layout = await makeSheet(video, out);

    const key = projectKey(render.project.userId, render.projectId, `renders/${render.id}/sheet-${randomUUID()}.jpg`);
    await putObject(key, readFileSync(out), "image/jpeg");
    // updateMany: the render may have been deleted while the sheet was being made; then the new object is an orphan.
    const { count } = await db.render.updateMany({ where: { id: render.id }, data: { sheetKey: key, sheetLayout: layout } });
    if (!count) {
      await deleteObject(key).catch(() => {});
      return;
    }
    if (render.sheetKey) await deleteObject(render.sheetKey).catch(() => {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

registerHandler("render_sheet", handleRenderSheet);
