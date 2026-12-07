import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { cleanupIncoming, cleanupOldImageSets, cleanupOldMedia, daysLeftLabel, RETENTION_DAYS } from "@/worker/handlers/cleanup";
import { db } from "@/lib/db";
import { getObject, headObject, imageSetKey, putObject, projectKey } from "@/lib/storage";
import { authedUser } from "../helpers/auth";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(resetDb);

const DAY = 86_400_000;

async function projectAged(days: number) {
  const { user, project } = await seedProject();
  const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", videoStatus: "done" });
  const img = projectKey(user.id, project.id, "scenes/0/image.png");
  const out = projectKey(user.id, project.id, "renders/r.mp4");
  await putObject(img, Buffer.from("i"), "image/png");
  await putObject(out, Buffer.from("v"), "video/mp4");
  await db.scene.update({ where: { id: scene.id }, data: { imageKey: img, videoKey: img } });
  await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: out } });
  await db.$executeRaw`UPDATE "Project" SET "updatedAt" = ${new Date(Date.now() - days * DAY)} WHERE id = ${project.id}`;
  return { project, img, out };
}

describe("cleanupOldMedia", () => {
  it(`deletes media of projects untouched for more than ${RETENTION_DAYS} days`, async () => {
    expect(RETENTION_DAYS).toBe(30);
    const { project, img, out } = await projectAged(31);
    const res = await cleanupOldMedia(new Date());
    expect(res.deleted).toBeGreaterThanOrEqual(4); // 2 input images + scene image + render
    await expect(getObject(img)).rejects.toThrow();
    await expect(getObject(out)).rejects.toThrow();
    const scene = await db.scene.findFirstOrThrow({ where: { projectId: project.id } });
    expect(scene).toMatchObject({ imageKey: null, videoKey: null, imageStatus: "idle", videoStatus: "idle" });
    expect((await db.render.findFirstOrThrow({ where: { projectId: project.id } })).outputKey).toBeNull();
    expect(await db.asset.count({ where: { projectId: project.id } })).toBe(0);
  });

  it("also removes the contact sheet and clears its columns", async () => {
    const { project, out } = await projectAged(31);
    const render = await db.render.findFirstOrThrow({ where: { projectId: project.id } });
    const sheet = projectKey(project.userId, project.id, `renders/${render.id}/sheet-x.jpg`);
    await putObject(sheet, Buffer.from("s"), "image/jpeg");
    await db.render.update({ where: { id: render.id }, data: { sheetKey: sheet, sheetLayout: { cols: 5, rows: 4, times: [] } } });
    await cleanupOldMedia(new Date());
    expect(await headObject(sheet)).toBeNull();
    expect(await headObject(out)).toBeNull();
    const after = await db.render.findUniqueOrThrow({ where: { id: render.id } });
    expect(after.sheetKey).toBeNull();
    expect(after.sheetLayout).toBeNull();
  });

  it("leaves projects younger than the limit untouched", async () => {
    const { img, out } = await projectAged(29);
    await cleanupOldMedia(new Date());
    expect((await getObject(img)).toString()).toBe("i");
    expect((await getObject(out)).toString()).toBe("v");
  });
});

describe("cleanupOldImageSets", () => {
  async function setAged(days: number, email: string) {
    const { user } = await authedUser(email);
    const set = await db.imageSet.create({ data: { userId: user.id, purpose: "post", prompt: "p", aspectRatio: "4:5", count: 3, withText: false } });
    const key = imageSetKey(user.id, set.id, "images/0/base.png");
    await putObject(key, Buffer.from("i"), "image/png");
    await db.generatedImage.create({ data: { setId: set.id, index: 0, idea: "ý", status: "done", baseKey: key, outputKey: key } });
    await db.$executeRaw`UPDATE "ImageSet" SET "updatedAt" = ${new Date(Date.now() - days * DAY)} WHERE id = ${set.id}`;
    return { set, key };
  }

  it(`deletes image sets untouched for more than ${RETENTION_DAYS} days, files and rows`, async () => {
    const old = await setAged(31, "old@b.vn");
    const recent = await setAged(5, "new@b.vn");
    expect(await cleanupOldImageSets(new Date())).toBe(1);
    expect(await headObject(old.key)).toBeNull();
    expect(await db.imageSet.findUnique({ where: { id: old.set.id } })).toBeNull();
    expect(await headObject(recent.key)).not.toBeNull();
    expect(await db.generatedImage.count({ where: { setId: recent.set.id } })).toBe(1);
  });
});

describe("cleanupIncoming", () => {
  it("deletes template zips uploaded but never confirmed, after a day", async () => {
    await putObject("lib/incoming/u1/a.zip", Buffer.from("z"), "application/zip");
    await putObject("lib/shared/t1/v1.zip", Buffer.from("z"), "application/zip");
    expect(await cleanupIncoming(new Date())).toEqual({ deleted: 0 });
    expect(await cleanupIncoming(new Date(Date.now() + 2 * DAY))).toEqual({ deleted: 1 });
    expect(await headObject("lib/incoming/u1/a.zip")).toBeNull();
    expect(await headObject("lib/shared/t1/v1.zip")).not.toBeNull();
  });
});

describe("daysLeftLabel", () => {
  it("counts down from 30 days", () => {
    const now = new Date();
    expect(daysLeftLabel(new Date(now.getTime() - 25 * DAY), now)).toBe("Còn 5 ngày");
    expect(daysLeftLabel(new Date(now.getTime() - 29.5 * DAY), now)).toBe("Xóa trong hôm nay");
  });
});
