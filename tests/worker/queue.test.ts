import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { registerHandler, runJob, MAX_VIDEO_JOBS_PER_USER } from "@/worker/runner";
import { enqueue, stopQueue, JOB_TYPES, queueOptions } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";

async function setup(withKey = true) {
  const user = await db.user.create({ data: { email: "a@b.vn", passwordHash: "x" } });
  const project = await db.project.create({ data: { userId: user.id, title: "P", config: {} } });
  if (withKey) await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
  return { user, project };
}

const newJob = (userId: string, projectId: string, type: "script" | "scene_video" = "script") =>
  db.job.create({ data: { userId, projectId, type } });

beforeEach(resetDb);
afterAll(() => stopQueue());

describe("runJob", () => {
  it("marks the job done when the handler succeeds and passes the decrypted key", async () => {
    const { user, project } = await setup();
    let seenKey = "";
    registerHandler("script", async (_job, ctx) => {
      seenKey = ctx.apiKey;
    });
    const job = await newJob(user.id, project.id);
    expect(await runJob(job.id)).toBe("done");
    const row = await db.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(row.status).toBe("done");
    expect(row.startedAt).not.toBeNull();
    expect(row.finishedAt).not.toBeNull();
    expect(seenKey).toBe("AIzaSyTESTKEY000000000000000000000000");
  });

  it("records the handler's userMessage when it fails", async () => {
    const { user, project } = await setup();
    registerHandler("script", async () => {
      throw Object.assign(new Error("internal"), { userMessage: "X" });
    });
    const job = await newJob(user.id, project.id);
    expect(await runJob(job.id)).toBe("failed");
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).error).toBe("X");
  });

  it("uses a generic Vietnamese message for unexpected errors", async () => {
    const { user, project } = await setup();
    registerHandler("script", async () => {
      throw new Error("boom");
    });
    const job = await newJob(user.id, project.id);
    await runJob(job.id);
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).error).toBe("Lỗi không xác định, vui lòng thử lại");
  });

  it("fails with a clear message when the user has no API key", async () => {
    const { user, project } = await setup(false);
    registerHandler("script", async () => {});
    const job = await newJob(user.id, project.id);
    expect(await runJob(job.id)).toBe("failed");
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).error).toBe("Bạn chưa nhập API key");
  });

  it(`runs at most ${3} scene_video jobs per user at once`, async () => {
    expect(MAX_VIDEO_JOBS_PER_USER).toBe(3);
    const { user, project } = await setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    registerHandler("scene_video", () => gate);
    const jobs = await Promise.all([1, 2, 3, 4, 5].map(() => newJob(user.id, project.id, "scene_video")));
    const runs = jobs.map((j) => runJob(j.id));
    await new Promise((r) => setTimeout(r, 300));
    expect(await db.job.count({ where: { status: "running" } })).toBe(3);
    release();
    const results = await Promise.all(runs);
    expect(results.filter((r) => r === "deferred")).toHaveLength(2);
    expect(await db.job.count({ where: { status: "queued" } })).toBe(2);
  });
});

describe("enqueue", () => {
  it("creates a queued Job row and returns its id", async () => {
    const { user, project } = await setup();
    const id = await enqueue({ userId: user.id, projectId: project.id, type: "script" });
    expect((await db.job.findUniqueOrThrow({ where: { id } })).status).toBe("queued");
  });
});

describe("publish queue", () => {
  it("is a job type with a 30-minute expiry and no retries", () => {
    expect(JOB_TYPES).toContain("publish");
    expect(queueOptions("publish")).toEqual({ retryLimit: 0, expireInSeconds: 1800 });
  });
});

describe("image queues", () => {
  it("has the three image job types; image_gen expires after 10 minutes", () => {
    for (const t of ["image_ideas", "image_gen", "image_text"] as const) expect(JOB_TYPES).toContain(t);
    expect(queueOptions("image_gen")).toEqual({ retryLimit: 0, expireInSeconds: 600 });
  });
});
