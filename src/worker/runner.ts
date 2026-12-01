import type { Job, JobType } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getUserKey } from "@/lib/apikey";
import { UserError } from "@/lib/google/errors";
import { failJobDomain } from "@/worker/recovery";

export type HandlerCtx = { apiKey: string };
export type Handler = (job: Job, ctx: HandlerCtx) => Promise<void>;
export type RunResult = "done" | "failed" | "deferred" | "skipped";

export const MAX_VIDEO_JOBS_PER_USER = 3;
const GENERIC_ERROR = "Lỗi không xác định, vui lòng thử lại";

const handlers = new Map<JobType, Handler>();
export const registerHandler = (type: JobType, fn: Handler) => void handlers.set(type, fn);

/** Atomically moves a queued job to running; returns false if it must wait for a per-user slot. */
async function claim(job: Job): Promise<boolean> {
  return db.$transaction(async (tx) => {
    if (job.type === "scene_video") {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${job.userId}))`;
      const running = await tx.job.count({ where: { userId: job.userId, type: "scene_video", status: "running" } });
      if (running >= MAX_VIDEO_JOBS_PER_USER) return false;
    }
    const res = await tx.job.updateMany({
      where: { id: job.id, status: "queued" },
      data: { status: "running", startedAt: new Date() },
    });
    return res.count === 1;
  });
}

async function finish(jobId: string, status: "done" | "failed", error?: string) {
  await db.job.update({ where: { id: jobId }, data: { status, error: error ?? null, finishedAt: new Date() } });
}

/** Every failure path ends here: the Job row and the scene/render/project it worked on both become retryable. */
async function fail(job: Job, err: unknown): Promise<"failed"> {
  const userMessage = (err as { userMessage?: string })?.userMessage;
  if (!userMessage) console.error(`[worker] job ${job.id} (${job.type}) failed:`, (err as Error)?.stack ?? err);
  const message = userMessage ?? GENERIC_ERROR;
  await finish(job.id, "failed", message);
  await failJobDomain(job, message);
  return "failed";
}

export async function runJob(jobId: string): Promise<RunResult> {
  const job = await db.job.findUnique({ where: { id: jobId } });
  if (!job || job.status !== "queued") return "skipped";

  let handler: Handler | undefined;
  let apiKey: string | null;
  try {
    handler = handlers.get(job.type);
    if (!handler) throw new Error(`no handler for ${job.type}`);
    apiKey = await getUserKey(job.userId);
    if (!apiKey) throw new UserError("Bạn chưa nhập API key");
    if (!(await claim(job))) return "deferred";
  } catch (err) {
    return fail(job, err);
  }

  try {
    await handler({ ...job, status: "running" }, { apiKey });
    await finish(job.id, "done");
    return "done";
  } catch (err) {
    return fail(job, err);
  }
}
