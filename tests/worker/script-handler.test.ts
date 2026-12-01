import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

const generateContent = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));

import { handleScript } from "@/worker/handlers/script";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(async () => {
  await resetDb();
  generateContent.mockReset();
});

const scenes = (n: number, tag = "") =>
  JSON.stringify({
    scenes: Array.from({ length: n }, (_, i) => ({ description: `cảnh ${i}${tag}`, camera: "c", action: "a", dialogue: "d" })),
  });

describe("handleScript", () => {
  it("writes the scenes in order and marks the project scripted", async () => {
    const { user, project } = await seedProject();
    generateContent.mockResolvedValue({ text: scenes(4) });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "script" } });
    await handleScript(job, { apiKey: "k" });
    const rows = await db.scene.findMany({ where: { projectId: project.id }, orderBy: { index: "asc" } });
    expect(rows.map((r) => r.description)).toEqual(["cảnh 0", "cảnh 1", "cảnh 2", "cảnh 3"]);
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe("scripted");
    const parts = generateContent.mock.calls[0][0].contents[0].parts;
    expect(parts.filter((p: { inlineData?: unknown }) => p.inlineData)).toHaveLength(2);
  });

  it("replaces previous scenes when re-run", async () => {
    const { user, project } = await seedProject();
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "script" } });
    generateContent.mockResolvedValue({ text: scenes(4) });
    await handleScript(job, { apiKey: "k" });
    generateContent.mockResolvedValue({ text: scenes(4, " mới") });
    await handleScript(job, { apiKey: "k" });
    const rows = await db.scene.findMany({ where: { projectId: project.id } });
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.description.endsWith(" mới"))).toBe(true);
  });

  it("returns a never-scripted project to draft when generation fails", async () => {
    const { user, project } = await seedProject();
    generateContent.mockResolvedValue({ text: scenes(2) });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "script" } });
    await expect(handleScript(job, { apiKey: "k" })).rejects.toMatchObject({ userMessage: "Kịch bản lỗi, vui lòng lập lại" });
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe("draft");
  });
});
