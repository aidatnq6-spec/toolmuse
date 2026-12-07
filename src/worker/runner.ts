import type { Job, JobType } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { KeyError, getUserKey } from "@/lib/apikey";
import { MSG, UserError } from "@/lib/google/errors";
import { OR_MSG } from "@/lib/openrouter/video";
import { enqueue } from "@/lib/jobs/queue";
import { ProjectConfigSchema } from "@/lib/project/options";
import { env } from "@/lib/env";
import { failJobDomain } from "@/worker/recovery";

export type HandlerCtx = { apiKey: string };
export type Handler = (job: Job, ctx: HandlerCtx) => Promise<void>;
export type RunResult = "done" | "failed" | "deferred" | "skipped";

export const MAX_VIDEO_JOBS_PER_USER = 3;
const GENERIC_ERROR = "Lỗi không xác định, vui lòng thử lại";

const handlers = new Map<JobType, Handler>();
export const registerHandler = (type: JobType, fn: Handler) => void handlers.set(type, fn);

/** The project a video job works on. Image jobs have none; a video job without one is a bug. */
export function projectOf(job: Pick<Job, "id" | "type" | "projectId">): string {
  if (!job.projectId) throw new Error(`${job.type} job ${job.id} has no project`);
  return job.projectId;
}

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
  // updateMany: the row is gone if its image set was deleted while the job ran.
  await db.job.updateMany({ where: { id: jobId }, data: { status, error: error ?? null, finishedAt: new Date() } });
}

const NOT_RETRYABLE = new Set<string>([
  MSG.blockedScene,
  MSG.blockedPrompt,
  MSG.noCredit,
  MSG.noModel,
  "Bạn chưa nhập API key",
  "Cần tạo ảnh cảnh này trước",
  OR_MSG.noCredit,
  OR_MSG.invalidKey,
  OR_MSG.noKey,
  OR_MSG.noModel,
]);

/** Worth another attempt? Overload/network yes; content refusal, bad key, no credit, missing input never. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof KeyError) return false;
  const msg = (err as { userMessage?: string })?.userMessage;
  return !msg || !NOT_RETRYABLE.has(msg);
}

/** "Tự tạo lại khi lỗi": queue another attempt of a scene job if the project allows it. Returns true if queued. */
async function maybeRetry(job: Job, err: unknown): Promise<boolean> {
  if ((job.type !== "scene_image" && job.type !== "scene_video") || !job.sceneId || !isRetryable(err)) return false;
  const project = await db.project.findUnique({ where: { id: projectOf(job) }, select: { config: true } });
  const cfg = ProjectConfigSchema.safeParse(project?.config);
  if (!cfg.success || cfg.data.autoRetry <= job.attempt) return false;
  const field = job.type === "scene_image" ? "imageStatus" : "videoStatus";
  await db.scene.update({ where: { id: job.sceneId }, data: { [field]: "queued", error: null } });
  await enqueue({ userId: job.userId, projectId: projectOf(job), type: job.type, sceneId: job.sceneId, attempt: job.attempt + 1 });
  return true;
}

/** Every failure path ends here: the Job row and the scene/render/project it worked on both become retryable. */
async function fail(job: Job, err: unknown): Promise<"failed"> {
  const userMessage = (err as { userMessage?: string })?.userMessage;
  if (!userMessage) console.error(`[worker] job ${job.id} (${job.type}) failed:`, (err as Error)?.stack ?? err);
  const message = userMessage ?? GENERIC_ERROR;
  await finish(job.id, "failed", message);
  if (!(await maybeRetry(job, err).catch(() => false))) await failJobDomain(job, message);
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
    // Posting goes through Upload-Post with its own key; re-drawing an image's text, the contact sheet (ffmpeg only) and offline test mode never call Google.
    const needsGoogle = job.type !== "publish" && job.type !== "image_text" && job.type !== "render_sheet" && env.MEDIA_MODE !== "offline";
    apiKey = job.type === "publish" ? null : await getUserKey(job.userId);
    if (!apiKey && needsGoogle) throw new UserError("Bạn chưa nhập API key");
    if (!(await claim(job))) return "deferred";
  } catch (err) {
    return fail(job, err);
  }

  try {
    await handler({ ...job, status: "running" }, { apiKey: apiKey ?? "" });
    await finish(job.id, "done");
    return "done";
  } catch (err) {
    return fail(job, err);
  }
}
