import { PgBoss } from "pg-boss";
import type { JobType } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export const JOB_TYPES: JobType[] = ["script", "scene_image", "scene_video", "scene_audio", "render", "publish", "image_ideas", "image_gen", "image_text", "render_sheet"];
export const queueName = (type: JobType) => `muse.${type}`;
export type QueueMessage = { jobId: string };

/** No automatic retries (users retry from the UI). Veo jobs poll for up to 15 min and publish up to 20, so they get a longer expiry. */
export function queueOptions(type: JobType): { retryLimit: number; expireInSeconds: number } {
  const expireInSeconds = type === "scene_video" ? 1500 : type === "render" || type === "publish" ? 1800 : type === "image_gen" ? 600 : 900;
  return { retryLimit: 0, expireInSeconds };
}

let bossPromise: Promise<PgBoss> | undefined;

export function getBoss(): Promise<PgBoss> {
  bossPromise ??= (async () => {
    const boss = new PgBoss({ connectionString: env.DATABASE_URL });
    boss.on("error", (err) => console.error("[queue]", err.message));
    await boss.start();
    for (const type of JOB_TYPES) {
      const opts = queueOptions(type);
      await boss.createQueue(queueName(type), opts);
      await boss.updateQueue(queueName(type), opts).catch(() => {}); // apply new options to queues created earlier
    }
    await boss.createQueue("muse.cleanup", { retryLimit: 0 });
    await boss.createQueue("muse.billing-poll", { retryLimit: 0 });
    return boss;
  })();
  return bossPromise;
}

export async function stopQueue(opts: { graceful?: boolean; timeoutMs?: number } = {}): Promise<void> {
  if (!bossPromise) return;
  const boss = await bossPromise;
  bossPromise = undefined;
  await boss.stop({ graceful: opts.graceful ?? false, timeout: opts.timeoutMs });
}

/** Creates a queued Job row and its pg-boss message. No automatic retries: users retry from the UI. */
export async function enqueue(input: { userId: string; projectId?: string; imageSetId?: string; imageId?: string; renderId?: string; type: JobType; sceneId?: string; postId?: string; attempt?: number }): Promise<string> {
  const job = await db.job.create({ data: { ...input, status: "queued" } });
  await send(job.id, input.type);
  return job.id;
}

export async function send(jobId: string, type: JobType, startAfterSeconds?: number): Promise<void> {
  const boss = await getBoss();
  await boss.send(queueName(type), { jobId } satisfies QueueMessage, startAfterSeconds ? { startAfter: startAfterSeconds } : undefined);
}
