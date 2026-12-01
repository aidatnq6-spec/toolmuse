import { PgBoss } from "pg-boss";
import type { JobType } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export const JOB_TYPES: JobType[] = ["script", "scene_image", "scene_video", "scene_audio", "render"];
export const queueName = (type: JobType) => `muse.${type}`;
export type QueueMessage = { jobId: string };

let bossPromise: Promise<PgBoss> | undefined;

export function getBoss(): Promise<PgBoss> {
  bossPromise ??= (async () => {
    const boss = new PgBoss({ connectionString: env.DATABASE_URL });
    boss.on("error", (err) => console.error("[queue]", err.message));
    await boss.start();
    for (const type of JOB_TYPES) await boss.createQueue(queueName(type), { retryLimit: 0 });
    await boss.createQueue("muse.cleanup", { retryLimit: 0 });
    return boss;
  })();
  return bossPromise;
}

export async function stopQueue(): Promise<void> {
  if (!bossPromise) return;
  const boss = await bossPromise;
  bossPromise = undefined;
  await boss.stop({ graceful: false });
}

/** Creates a queued Job row and its pg-boss message. No automatic retries: users retry from the UI. */
export async function enqueue(input: { userId: string; projectId: string; type: JobType; sceneId?: string }): Promise<string> {
  const job = await db.job.create({ data: { ...input, status: "queued" } });
  await send(job.id, input.type);
  return job.id;
}

export async function send(jobId: string, type: JobType, startAfterSeconds?: number): Promise<void> {
  const boss = await getBoss();
  await boss.send(queueName(type), { jobId } satisfies QueueMessage, startAfterSeconds ? { startAfter: startAfterSeconds } : undefined);
}
