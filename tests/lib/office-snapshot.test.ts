import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { buildOfficeSnapshot } from "@/lib/admin/office";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(resetDb);

describe("buildOfficeSnapshot", () => {
  it("puts every recent project in its room and lists running jobs across all users", async () => {
    // User A: one project waiting for review, one project making videos.
    const a = await seedProject({ withAssets: false });
    await seedScenes(a.project.id, 2, { imageStatus: "done", videoStatus: "done", videoKey: "v" });
    await db.render.create({ data: { projectId: a.project.id, settings: {}, status: "done", outputKey: "u/x/out.mp4" } });

    const vid = await db.project.create({ data: { userId: a.user.id, title: "Dê nỉ Tết", config: {}, status: "scripted" } });
    const scenes = await seedScenes(vid.id, 4, { imageStatus: "done", videoStatus: "running" });
    for (const s of scenes) {
      await db.job.create({ data: { userId: a.user.id, projectId: vid.id, sceneId: s.id, type: "scene_video", status: "running", startedAt: new Date() } });
    }
    for (let i = 0; i < 2; i++) await db.job.create({ data: { userId: a.user.id, projectId: vid.id, sceneId: scenes[0].id, type: "scene_video", status: "queued" } });

    // User B: a draft, and an image-stage project last touched 40 days ago.
    const b = await seedProject({ withAssets: false, withKey: false });
    const old = await db.project.create({ data: { userId: b.user.id, title: "Cũ", config: {}, status: "scripted" } });
    await seedScenes(old.id, 1);
    await db.$executeRaw`UPDATE "Project" SET "updatedAt" = now() - interval '40 days' WHERE id = ${old.id}`;

    const snap = await buildOfficeSnapshot(null);
    expect(snap.rooms.review.projectCount).toBe(1);
    expect(snap.rooms.video.projectCount).toBe(1);
    expect(snap.rooms.video.working).toHaveLength(4);
    expect(snap.rooms.video.queued).toBe(2);
    expect(typeof snap.rooms.video.working[0].sceneIndex).toBe("number");
    expect(snap.rooms.video.working[0].projectTitle).toBe("Dê nỉ Tết");
    expect(snap.draftCount).toBe(1);
    expect(snap.rooms.review.projects[0].stage).toBe("review");
    expect(snap.rooms.image.projectCount).toBe(0);

    const json = JSON.stringify(snap);
    for (const leak of ["dialogue", "config", "storageKey", "http"]) expect(json).not.toContain(leak);
    const emails = [...Object.values(snap.rooms).flatMap((r) => [...r.working, ...r.projects].map((x) => x.userEmail))];
    expect(emails.length).toBeGreaterThan(0);
    expect(emails.every((e) => e.includes("…"))).toBe(true);
  });

  it("keeps an approved video on the shelf when a later re-render failed", async () => {
    const { project } = await seedProject({ withAssets: false });
    await seedScenes(project.id, 1, { imageStatus: "done", videoStatus: "done", videoKey: "v" });
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/a.mp4", reviewStatus: "approved", createdAt: new Date(Date.now() - 60_000) } });
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "failed" } });
    const snap = await buildOfficeSnapshot(null);
    expect(snap.rooms.done.projectCount).toBe(1);
    expect(snap.rooms.render.projectCount).toBe(0);
  });

  it("does not leave a Google Flow project (clips, no images) in the image room", async () => {
    const { project } = await seedProject({ withAssets: false });
    await seedScenes(project.id, 2, { imageStatus: "idle", videoStatus: "done", videoKey: "v" });
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "u/x/a.mp4" } });
    const snap = await buildOfficeSnapshot(null);
    expect(snap.rooms.image.projectCount).toBe(0);
    expect(snap.rooms.review.projectCount).toBe(1);
  });
});
