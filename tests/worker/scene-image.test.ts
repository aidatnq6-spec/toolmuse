import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

const generateContent = vi.fn();
const { orImage } = vi.hoisted(() => ({ orImage: vi.fn() }));
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));
vi.mock("@/lib/openrouter/image", () => ({ generateImageOpenRouter: orImage }));

import { handleSceneImage } from "@/worker/handlers/scene-image";
import { runJob } from "@/worker/runner";
import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { getObject } from "@/lib/storage";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(async () => {
  await resetDb();
  generateContent.mockReset();
  orImage.mockReset();
});

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]);
const ok = { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: png.toString("base64") } }] } }] };
const blocked = { candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [] } }] };

describe("scene_image jobs", () => {
  it("a blocked scene fails with a reason while the other scenes finish", async () => {
    const { user, project } = await seedProject({ sceneCount: 3 });
    await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
    const scenes = await seedScenes(project.id, 3, { videoStatus: "done" });
    generateContent.mockImplementation(async (req: { contents: { parts: { text?: string }[] }[] }) =>
      req.contents[0].parts.some((p) => p.text?.includes("cảnh 1")) ? blocked : ok,
    );

    const jobs = [];
    for (const s of scenes) jobs.push(await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_image", sceneId: s.id } }));
    const results = await Promise.all(jobs.map((j) => runJob(j.id)));

    expect(results).toEqual(["done", "failed", "done"]);
    const after = await db.scene.findMany({ where: { projectId: project.id }, orderBy: { index: "asc" } });
    expect(after.map((s) => s.imageStatus)).toEqual(["done", "failed", "done"]);
    expect(after[1].error).toBe("Google từ chối nội dung cảnh này, hãy sửa mô tả");
    expect((await getObject(after[0].imageKey!)).equals(png)).toBe(true);
    expect(after[0].videoStatus).toBe("idle");
  });
});

describe("scene_image when Google refuses", () => {
  const quota = () => Object.assign(new Error("quota"), { status: 429 });

  async function sceneJob(withOrKey: boolean) {
    const { user, project } = await seedProject({ sceneCount: 1 });
    await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
    if (withOrKey) await saveUserKey(user.id, "sk-or-v1-abcdefghijklmnopqrstuvwxyz0001", "openrouter");
    const [scene] = await seedScenes(project.id, 1);
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_image", sceneId: scene.id } });
    return { scene, job };
  }

  it("falls back to OpenRouter on quota and marks the scene image", async () => {
    const { scene, job } = await sceneJob(true);
    generateContent.mockRejectedValue(quota());
    orImage.mockResolvedValue(png);
    await handleSceneImage(job, { apiKey: "AIzaSyTESTKEY000000000000000000000000" });
    expect(orImage.mock.calls[0][0]).toBe("sk-or-v1-abcdefghijklmnopqrstuvwxyz0001");
    const after = await db.scene.findUniqueOrThrow({ where: { id: scene.id } });
    expect(after).toMatchObject({ imageStatus: "done", imageVia: "openrouter" });
    expect((await getObject(after.imageKey!)).equals(png)).toBe(true);
  });

  it("a Google redraw clears imageVia, and any new image clears videoVia", async () => {
    const { scene, job } = await sceneJob(true);
    await db.scene.update({ where: { id: scene.id }, data: { imageVia: "openrouter", videoVia: "openrouter" } });
    generateContent.mockResolvedValue(ok);
    await handleSceneImage(job, { apiKey: "AIzaSyTESTKEY000000000000000000000000" });
    expect(orImage).not.toHaveBeenCalled();
    expect(await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).toMatchObject({ imageStatus: "done", imageVia: null, videoVia: null });
  });

  it("without an OpenRouter key keeps the quota error", async () => {
    const { scene, job } = await sceneJob(false);
    generateContent.mockRejectedValue(quota());
    await expect(handleSceneImage(job, { apiKey: "AIzaSyTESTKEY000000000000000000000000" })).rejects.toBeDefined();
    expect(orImage).not.toHaveBeenCalled();
    expect(await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).toMatchObject({ imageStatus: "failed", error: "Hết hạn mức Google, thử lại sau ít phút" });
  });
});
