import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { registerHandler, runJob, isRetryable } from "@/worker/runner";
import { stopQueue } from "@/lib/jobs/queue";
import { KeyError } from "@/lib/apikey";
import { MSG, UserError } from "@/lib/google/errors";
import { OR_MSG } from "@/lib/openrouter/video";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes, validConfig } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(resetDb);

async function setup(autoRetry: number) {
  const { user, project } = await seedProject();
  await db.project.update({ where: { id: project.id }, data: { config: { ...validConfig, autoRetry } } });
  const [scene] = await seedScenes(project.id, 1, { imageStatus: "queued" });
  const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_image", sceneId: scene.id } });
  return { scene, job };
}

describe("isRetryable", () => {
  it("retries overload and network errors but not refusals, credit, key or missing-image errors", () => {
    expect(isRetryable(new UserError(MSG.busy))).toBe(true);
    expect(isRetryable(new Error("socket hang up"))).toBe(true);
    for (const msg of [MSG.blockedScene, MSG.blockedPrompt, MSG.noCredit, MSG.noModel, "Bạn chưa nhập API key", "Cần tạo ảnh cảnh này trước", OR_MSG.noCredit, OR_MSG.invalidKey, OR_MSG.noKey, OR_MSG.noModel]) {
      expect(isRetryable(new UserError(msg))).toBe(false);
    }
    expect(isRetryable(new KeyError("invalid"))).toBe(false);
  });
});

describe("auto-retry", () => {
  it("queues one more attempt on a transient error, then fails the scene", async () => {
    const { scene, job } = await setup(1);
    registerHandler("scene_image", async () => {
      throw new UserError(MSG.busy);
    });

    expect(await runJob(job.id)).toBe("failed");
    const retry = await db.job.findFirstOrThrow({ where: { sceneId: scene.id, attempt: 1 } });
    expect(retry.status).toBe("queued");
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).imageStatus).toBe("queued");

    await runJob(retry.id);
    expect(await db.job.count({ where: { sceneId: scene.id } })).toBe(2);
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).imageStatus).toBe("failed");
  });

  it("never retries a content refusal even with 2 retries allowed", async () => {
    const { scene, job } = await setup(2);
    registerHandler("scene_image", async () => {
      throw new UserError(MSG.blockedScene);
    });
    await runJob(job.id);
    expect(await db.job.count({ where: { sceneId: scene.id } })).toBe(1);
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).error).toBe(MSG.blockedScene);
  });

  it("never retries when the prepaid balance is empty", async () => {
    const { scene, job } = await setup(2);
    registerHandler("scene_image", async () => {
      throw new UserError(MSG.noCredit);
    });
    await runJob(job.id);
    expect(await db.job.count({ where: { sceneId: scene.id } })).toBe(1);
  });

  it("does nothing extra when auto-retry is off", async () => {
    const { scene, job } = await setup(0);
    registerHandler("scene_image", async () => {
      throw new UserError(MSG.busy);
    });
    await runJob(job.id);
    expect(await db.job.count({ where: { sceneId: scene.id } })).toBe(1);
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).imageStatus).toBe("failed");
  });
});
