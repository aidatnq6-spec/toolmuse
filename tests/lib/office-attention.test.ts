import { describe, it, expect, beforeEach } from "vitest";
import { buildOfficeSnapshot, projectFaults, userAttention, type FaultInput } from "@/lib/admin/office";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { seedProject, seedScenes } from "../helpers/fixtures";

const T0 = new Date("2026-12-05T01:00:00Z");
const T1 = new Date("2026-12-05T02:00:00Z");
const scene = (o: Partial<FaultInput["scenes"][number]> = {}) => ({ index: 0, imageStatus: "done", videoStatus: "done", error: null, ...o });
const input = (o: Partial<FaultInput> = {}): FaultInput => ({ status: "scripted", scenes: [scene()], scriptJob: null, latestRender: null, latestDone: null, ...o });

describe("projectFaults", () => {
  it("reports nothing for a healthy project", () => {
    expect(projectFaults(input())).toEqual([]);
  });

  it("reports a failed script, even on a draft with no scenes", () => {
    const f = projectFaults(input({ status: "draft", scenes: [], scriptJob: { status: "failed", error: "Hết tiền", createdAt: T0 } }));
    expect(f).toEqual([{ room: "script", message: "Hết tiền", sceneIndex: null }]);
  });

  it("drops a script failure once the script runs again or a video was finished after it", () => {
    const failed = { status: "failed", error: "x", createdAt: T0 };
    expect(projectFaults(input({ status: "scripting", scriptJob: failed }))).toEqual([]);
    expect(projectFaults(input({ scriptJob: { ...failed, status: "done" } }))).toEqual([]);
    expect(projectFaults(input({ scriptJob: failed, latestDone: { createdAt: T1 } }))).toEqual([]);
    expect(projectFaults(input({ scriptJob: { ...failed, createdAt: T1 }, latestDone: { createdAt: T0 } }))).toHaveLength(1);
  });

  it("reports failed scene images and videos, but not an image whose scene already has a clip", () => {
    const f = projectFaults(input({ scenes: [
      scene({ index: 0, imageStatus: "failed", videoStatus: "done" }),
      scene({ index: 1, videoStatus: "failed", error: "Quá tải" }),
      scene({ index: 2, imageStatus: "failed", videoStatus: "idle", error: "Bị từ chối" }),
    ] }));
    expect(f).toEqual([
      { room: "image", message: "Bị từ chối", sceneIndex: 2 },
      { room: "video", message: "Quá tải", sceneIndex: 1 },
    ]);
  });

  it("reports a failed merge only while the scenes it merged are still complete", () => {
    const latestRender = { status: "failed", error: "Lỗi ghép" };
    expect(projectFaults(input({ latestRender }))).toEqual([{ room: "render", message: "Lỗi ghép", sceneIndex: null }]);
    expect(projectFaults(input({ latestRender, scenes: [scene({ imageStatus: "idle", videoStatus: "idle" })] }))).toEqual([]);
  });
});

describe("attention list", () => {
  beforeEach(resetDb);

  it("can be limited to one person's projects", async () => {
    const a = await seedProject({ withAssets: false, withKey: false });
    const b = await seedProject({ withAssets: false, withKey: false });
    for (const p of [a, b]) await seedScenes(p.project.id, 1, { imageStatus: "failed", videoStatus: "idle" });
    expect((await buildOfficeSnapshot(a.user.id)).attention).toHaveLength(2);
    expect((await userAttention(a.user.id)).map((i) => i.projectId)).toEqual([a.project.id]);
  });

  it("lists errors before reviews, one row per project, and marks whose project it is", async () => {
    const a = await seedProject({ withAssets: false, withKey: false });
    const b = await seedProject({ withAssets: false, withKey: false });
    const done = { imageStatus: "done", videoStatus: "done", videoKey: "v" } as const;

    await seedScenes(a.project.id, 1, done);
    await db.render.create({ data: { projectId: a.project.id, settings: {}, status: "done", outputKey: "u/x/a.mp4", createdAt: T0 } });
    const newer = await db.project.create({ data: { userId: a.user.id, title: "Mới hơn", config: {}, status: "done" } });
    await seedScenes(newer.id, 1, done);
    await db.render.create({ data: { projectId: newer.id, settings: {}, status: "done", outputKey: "u/x/b.mp4", createdAt: T1 } });

    // Waiting for review, but a re-merge failed: one row, as an error.
    const both = await db.project.create({ data: { userId: a.user.id, title: "Vừa lỗi vừa chờ", config: {}, status: "scripted" } });
    await seedScenes(both.id, 1, done);
    await db.render.create({ data: { projectId: both.id, settings: {}, status: "done", outputKey: "u/x/c.mp4", createdAt: T0 } });
    await db.render.create({ data: { projectId: both.id, settings: {}, status: "failed", error: "Lỗi ghép", createdAt: T1 } });
    await db.job.create({ data: { userId: a.user.id, projectId: both.id, type: "render", status: "failed", error: "Lỗi ghép", finishedAt: T0 } });

    // Someone else's project with two failed scenes, failed later.
    const scenes = await seedScenes(b.project.id, 2, { imageStatus: "done", videoStatus: "failed" });
    await db.job.create({ data: { userId: b.user.id, projectId: b.project.id, sceneId: scenes[0].id, type: "scene_video", status: "failed", finishedAt: T1 } });

    const snap = await buildOfficeSnapshot(a.user.id);
    expect(snap.attention.map((x) => [x.projectId, x.kind, x.mine])).toEqual([
      [b.project.id, "error", false],
      [both.id, "error", true],
      [newer.id, "review", true],
      [a.project.id, "review", true],
    ]);
    expect(snap.attention[0]).toMatchObject({ sceneIndex: 0, more: 1, at: T1.toISOString() });
    expect(snap.attention[0].message).toBeTruthy();
    expect(snap.attention[0].userEmail).toContain("…");
    expect(snap.rooms.video.errorCount).toBe(2);
    expect(snap.rooms.render.errorCount).toBe(1);
    expect(snap.rooms.script.errorCount).toBe(0);
    for (const leak of ["dialogue", "config", "storageKey", "http", "mp4"]) expect(JSON.stringify(snap)).not.toContain(leak);
  });

  it("shows a draft whose only script job failed, and clears it when a newer one succeeds", async () => {
    const { user, project } = await seedProject({ withAssets: false, withKey: false });
    const job = (status: "failed" | "done", createdAt: Date) =>
      db.job.create({ data: { userId: user.id, projectId: project.id, type: "script", status, error: status === "failed" ? "Hết tiền" : null, createdAt } });
    await job("failed", T0);
    expect((await buildOfficeSnapshot(user.id)).attention).toMatchObject([{ kind: "error", message: "Hết tiền", more: 0 }]);
    await job("done", T1);
    expect((await buildOfficeSnapshot(user.id)).attention).toEqual([]);
  });
});

describe("template builds", () => {
  beforeEach(resetDb);

  it("a build's video waiting for review is in Cần xử lý, though the project has no scenes", async () => {
    const { user } = await seedProject({ withAssets: false, withKey: false });
    const p = await db.project.create({ data: { userId: user.id, title: "Mẫu dựng", config: {}, status: "done", buildTemplateId: "concept-02-lam-phat-long" } });
    await db.render.create({ data: { projectId: p.id, settings: {}, status: "done", outputKey: "u/x/build.mp4" } });
    expect((await userAttention(user.id)).filter((i) => i.projectId === p.id).map((i) => i.kind)).toEqual(["review"]);
  });
});
