import "dotenv/config";
import { getBoss, JOB_TYPES, queueName, send, type QueueMessage } from "@/lib/jobs/queue";
import { runJob } from "@/worker/runner";
import "@/worker/registry";

const DEFER_SECONDS = 15;

async function main() {
  const boss = await getBoss();
  for (const type of JOB_TYPES) {
    const concurrency = type === "scene_video" ? 10 : type === "render" ? 2 : 5;
    await boss.work<QueueMessage>(queueName(type), { localConcurrency: concurrency }, async ([msg]) => {
      const result = await runJob(msg.data.jobId);
      if (result === "deferred") await send(msg.data.jobId, type, DEFER_SECONDS);
    });
  }
  console.log("[worker] ready");
}

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
