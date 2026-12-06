import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";

describe("schema", () => {
  beforeEach(resetDb);

  async function seed() {
    const user = await db.user.create({ data: { email: "a@b.vn", passwordHash: "x" } });
    const project = await db.project.create({ data: { userId: user.id, title: "P", config: {} } });
    for (const index of [0, 1]) {
      await db.scene.create({ data: { projectId: project.id, index, description: "d", camera: "c", action: "a", dialogue: "" } });
    }
    await db.asset.create({ data: { projectId: project.id, kind: "product", storageKey: "k", mime: "image/jpeg", order: 0 } });
    await db.render.create({ data: { projectId: project.id, settings: {} } });
    await db.job.create({ data: { userId: user.id, projectId: project.id, type: "script" } });
    return project;
  }

  it("cascades scenes, assets, renders and jobs when a project is deleted", async () => {
    const project = await seed();
    await db.project.delete({ where: { id: project.id } });
    expect(await db.scene.count()).toBe(0);
    expect(await db.asset.count()).toBe(0);
    expect(await db.render.count()).toBe(0);
    expect(await db.job.count()).toBe(0);
  });

  it("rejects two scenes with the same index in one project", async () => {
    const project = await seed();
    await expect(
      db.scene.create({ data: { projectId: project.id, index: 1, description: "d", camera: "c", action: "a", dialogue: "" } }),
    ).rejects.toThrow();
  });
  it("allows one post per render and platform", async () => {
    const project = await seed();
    const render = await db.render.findFirstOrThrow({ where: { projectId: project.id } });
    await db.post.create({ data: { renderId: render.id, platform: "tiktok" } });
    await expect(db.post.create({ data: { renderId: render.id, platform: "tiktok" } })).rejects.toMatchObject({ code: "P2002" });
    await expect(db.post.create({ data: { renderId: render.id, platform: "facebook" } })).resolves.toMatchObject({ status: "queued" });
  });
  it("deletes image sets, images and their jobs with the user", async () => {
    const user = await db.user.create({ data: { email: "img@b.vn", passwordHash: "x" } });
    const set = await db.imageSet.create({ data: { userId: user.id, purpose: "thumbnail", prompt: "p", aspectRatio: "16:9", count: 3, withText: true } });
    await db.imageSetAsset.create({ data: { setId: set.id, kind: "product", storageKey: "k", mime: "image/jpeg", order: 0 } });
    const image = await db.generatedImage.create({ data: { setId: set.id, index: 0, idea: "i" } });
    await db.job.create({ data: { userId: user.id, type: "image_gen", imageSetId: set.id, imageId: image.id } });
    await db.user.delete({ where: { id: user.id } });
    expect(await db.imageSet.count()).toBe(0);
    expect(await db.imageSetAsset.count()).toBe(0);
    expect(await db.generatedImage.count()).toBe(0);
    expect(await db.job.count()).toBe(0);
  });
});
