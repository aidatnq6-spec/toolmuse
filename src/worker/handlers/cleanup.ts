import { db } from "@/lib/db";
import { deleteObject, listOlderThan } from "@/lib/storage";

export const RETENTION_DAYS = 30;
const DAY = 86_400_000;

/** "Còn N ngày" until a project's media is deleted (counted from its last update). */
export function daysLeftLabel(updatedAt: Date, now = new Date()): string {
  const left = Math.ceil(RETENTION_DAYS - (now.getTime() - updatedAt.getTime()) / DAY);
  return left <= 1 ? "Xóa trong hôm nay" : `Còn ${Math.min(left, RETENTION_DAYS)} ngày`;
}

/**
 * Deletes every stored object of projects not updated for RETENTION_DAYS, then clears the keys that pointed at them.
 * Runs daily at 03:00 Asia/Ho_Chi_Minh (scheduled by the worker).
 */
export async function cleanupOldMedia(now: Date): Promise<{ deleted: number }> {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * DAY);
  const projects = await db.project.findMany({
    where: {
      updatedAt: { lt: cutoff },
      OR: [
        { assets: { some: {} } },
        { scenes: { some: { OR: [{ imageKey: { not: null } }, { videoKey: { not: null } }, { audioKey: { not: null } }] } } },
        { renders: { some: { outputKey: { not: null } } } },
      ],
    },
    select: { id: true, userId: true },
  });

  let deleted = 0;
  for (const p of projects) {
    for (const key of await listOlderThan(`u/${p.userId}/p/${p.id}/`, now)) {
      await deleteObject(key);
      deleted++;
    }
    await db.$transaction([
      db.asset.deleteMany({ where: { projectId: p.id } }),
      db.scene.updateMany({
        where: { projectId: p.id },
        data: { imageKey: null, videoKey: null, audioKey: null, imageStatus: "idle", videoStatus: "idle" },
      }),
      db.render.updateMany({ where: { projectId: p.id }, data: { outputKey: null } }),
    ]);
  }
  if (deleted) console.log(`[cleanup] deleted ${deleted} objects from ${projects.length} projects`);
  return { deleted };
}

/** Deletes template zips uploaded but never confirmed (abandoned or failed uploads) once they are a day old. */
export async function cleanupIncoming(now: Date): Promise<{ deleted: number }> {
  const keys = await listOlderThan("lib/incoming/", new Date(now.getTime() - DAY));
  for (const key of keys) await deleteObject(key);
  if (keys.length) console.log(`[cleanup] deleted ${keys.length} abandoned template uploads`);
  return { deleted: keys.length };
}
