import "dotenv/config";
import { getBoss, JOB_TYPES, queueName, send, stopQueue, type QueueMessage } from "@/lib/jobs/queue";
import { runJob } from "@/worker/runner";
import { failOverdueMcpBuilds, recoverInterruptedJobs } from "@/worker/recovery";
import { cleanupIncoming, cleanupOldImageSets, cleanupOldMedia } from "@/worker/handlers/cleanup";
import { pollSepay, sepayClient } from "@/lib/billing/sepay";
import { env } from "@/lib/env";
import "@/worker/registry";

const DEFER_SECONDS = 15;
const MIN = 60_000;
/** Longer than the 15-minute Veo timeout plus download/upload. */
const RUNNING_STALE_MS = 25 * MIN;
/** A queued job whose pg-boss message was lost (deferred video jobs can legitimately wait a while). */
const QUEUED_STALE_MS = 3 * 60 * MIN;

async function main() {
  // Only one worker runs, so at start-up nothing can legitimately be running: fail leftovers from a crash or deploy.
  await recoverInterruptedJobs({ runningOlderThanMs: 0, queuedOlderThanMs: QUEUED_STALE_MS });
  await failOverdueMcpBuilds();
  const sweeper = setInterval(() => {
    recoverInterruptedJobs({ runningOlderThanMs: RUNNING_STALE_MS, queuedOlderThanMs: QUEUED_STALE_MS }).catch((e) => console.error("[recovery]", e));
    failOverdueMcpBuilds().catch((e) => console.error("[recovery]", e));
  }, 5 * MIN);

  const boss = await getBoss();
  for (const type of JOB_TYPES) {
    const concurrency = type === "scene_video" ? 10 : type === "render" || type === "render_sheet" ? 2 : type === "publish" || type === "image_gen" ? 3 : 5;
    await boss.work<QueueMessage>(queueName(type), { localConcurrency: concurrency }, async ([msg]) => {
      const result = await runJob(msg.data.jobId);
      if (result === "deferred") await send(msg.data.jobId, type, DEFER_SECONDS);
    });
  }
  await boss.schedule("muse.cleanup", "0 3 * * *", null, { tz: "Asia/Ho_Chi_Minh" });
  await boss.work("muse.cleanup", async () => {
    await cleanupOldMedia(new Date());
    await cleanupOldImageSets(new Date());
    await cleanupIncoming(new Date());
  });
  if (env.SEPAY_API_TOKEN && env.BANK_ACCOUNT) {
    const sepay = sepayClient(env.SEPAY_API_TOKEN, env.BANK_ACCOUNT);
    await boss.schedule("muse.billing-poll", "*/10 * * * *", null, { tz: "Asia/Ho_Chi_Minh" });
    await boss.work("muse.billing-poll", async () => {
      try {
        const r = await pollSepay(sepay);
        if (r.seen) console.log(`[billing] poll: ${r.seen} new, ${r.matched} matched`);
      } catch (e) {
        console.error(`[billing] poll failed: ${(e as Error).message}`);
      }
    });
  } else console.log("[billing] SEPAY_API_TOKEN chưa đặt: chỉ nhận giao dịch qua webhook");

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${signal}: finishing current jobs (max 50 s)…`);
    clearInterval(sweeper);
    await stopQueue({ graceful: true, timeoutMs: 50_000 }).catch(() => {});
    // Jobs still running are failed by the start-up recovery of the next worker.
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  console.log("[worker] ready");
}

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
