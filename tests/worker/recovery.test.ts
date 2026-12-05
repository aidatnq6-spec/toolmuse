import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { failOverdueMcpBuilds, recoverInterruptedJobs, INTERRUPTED } from "@/worker/recovery";
import { registerHandler, runJob } from "@/worker/runner";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(resetDb);

const MIN = 60_000;

describe("recoverInterruptedJobs", () => {
  it("fails jobs left running by a dead worker and frees the user's video slots", async () => {
    const { user, project } = await seedProject();
    const scenes = await seedScenes(project.id, 4, { imageStatus: "done", imageKey: "k" });
    for (const s of scenes.slice(0, 3)) {
      await db.scene.update({ where: { id: s.id }, data: { videoStatus: "running" } });
      await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_video", sceneId: s.id, status: "running", startedAt: new Date() } });
    }

    await recoverInterruptedJobs({ runningOlderThanMs: 0 });

    const after = await db.scene.findMany({ where: { projectId: project.id }, orderBy: { index: "asc" } });
    expect(after.slice(0, 3).map((s) => [s.videoStatus, s.error])).toEqual(Array(3).fill(["failed", INTERRUPTED]));
    expect(await db.job.count({ where: { status: "running" } })).toBe(0);

    registerHandler("scene_video", async () => {});
    const fresh = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_video", sceneId: scenes[3].id } });
    expect(await runJob(fresh.id)).toBe("done");
  });

  it("fails an interrupted render and returns the project to scripted", async () => {
    const { user, project } = await seedProject();
    await db.project.update({ where: { id: project.id }, data: { status: "rendering" } });
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "running" } });
    await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render", status: "running", startedAt: new Date() } });

    await recoverInterruptedJobs({ runningOlderThanMs: 0 });

    expect((await db.render.findFirstOrThrow()).status).toBe("failed");
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe("scripted");
  });

  it("only touches running jobs older than the threshold", async () => {
    const { user, project } = await seedProject();
    const [young, old] = await seedScenes(project.id, 2, { imageStatus: "done", imageKey: "k" });
    for (const [scene, age] of [[young, 5], [old, 25]] as const) {
      await db.scene.update({ where: { id: scene.id }, data: { videoStatus: "running" } });
      await db.job.create({
        data: { userId: user.id, projectId: project.id, type: "scene_video", sceneId: scene.id, status: "running", startedAt: new Date(Date.now() - age * MIN) },
      });
    }

    await recoverInterruptedJobs({ runningOlderThanMs: 20 * MIN });

    expect((await db.scene.findUniqueOrThrow({ where: { id: young.id } })).videoStatus).toBe("running");
    expect((await db.scene.findUniqueOrThrow({ where: { id: old.id } })).videoStatus).toBe("failed");
  });

  it("fails jobs stuck in queued for longer than the queued threshold", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "queued" });
    await db.job.create({
      data: { userId: user.id, projectId: project.id, type: "scene_image", sceneId: scene.id, createdAt: new Date(Date.now() - 3 * 60 * MIN) },
    });

    await recoverInterruptedJobs({ runningOlderThanMs: 20 * MIN, queuedOlderThanMs: 2 * 60 * MIN });

    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).imageStatus).toBe("failed");
  });
});

describe("runner failures before the handler runs", () => {
  it("returns a scripting project to draft when the user has no key", async () => {
    const { user, project } = await seedProject({ withKey: false });
    await db.project.update({ where: { id: project.id }, data: { status: "scripting" } });
    registerHandler("script", async () => {});
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "script" } });
    expect(await runJob(job.id)).toBe("failed");
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe("draft");
  });

  it("marks a queued scene image failed when the user has no key", async () => {
    const { user, project } = await seedProject({ withKey: false });
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "queued" });
    registerHandler("scene_image", async () => {});
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_image", sceneId: scene.id } });
    await runJob(job.id);
    const after = await db.scene.findUniqueOrThrow({ where: { id: scene.id } });
    expect(after).toMatchObject({ imageStatus: "failed", error: "Bạn chưa nhập API key" });
  });
});

describe("failOverdueMcpBuilds", () => {
  it("fails MCP builds running over 6 hours, and leaves runner builds alone", async () => {
    const user = await db.user.create({ data: { email: "mcp@muse.vn", passwordHash: "x" } });
    const make = async (source: string) => {
      const p = await db.project.create({ data: { userId: user.id, title: "P", config: {}, status: "rendering" } });
      return db.build.create({ data: { userId: user.id, projectId: p.id, source, templateId: "x", templateName: "X", input: {}, status: "running", startedAt: new Date(Date.now() - (6 * 60 + 1) * 60_000) } });
    };
    const mcp = await make("mcp");
    const runner = await make("runner");
    expect(await failOverdueMcpBuilds()).toBe(1);
    expect(await db.build.findUniqueOrThrow({ where: { id: mcp.id } })).toMatchObject({ status: "failed", error: "Quá 6 giờ mà Claude chưa báo xong" });
    expect((await db.project.findUniqueOrThrow({ where: { id: mcp.projectId } })).status).toBe("draft");
    expect((await db.build.findUniqueOrThrow({ where: { id: runner.id } })).status).toBe("running");
  });
});
