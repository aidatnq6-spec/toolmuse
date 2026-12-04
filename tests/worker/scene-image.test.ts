import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

const generateContent = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));

import "@/worker/handlers/scene-image";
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
