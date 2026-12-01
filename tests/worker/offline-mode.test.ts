import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

vi.hoisted(() => {
  process.env.MEDIA_MODE = "offline";
});
const generateContent = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));

import { db } from "@/lib/db";
import { handleScript } from "@/worker/handlers/script";
import { captionRender } from "@/lib/google/caption";
import { runJob, registerHandler } from "@/worker/runner";
import { getProjectStatus } from "@/lib/project/status";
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

describe("MEDIA_MODE=offline", () => {
  it("writes the script from templates without calling Google", async () => {
    const { user, project } = await seedProject();
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "script" } });
    await handleScript(job, { apiKey: "" });
    expect(generateContent).not.toHaveBeenCalled();
    expect(await db.scene.count({ where: { projectId: project.id } })).toBe(4);
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).globalStyle).toContain("offline");
  });

  it("writes the caption from templates without calling Google", async () => {
    const { project } = await seedProject();
    const render = await db.render.create({ data: { projectId: project.id, settings: {}, status: "done" } });
    const out = await captionRender({} as never, render.id);
    expect(generateContent).not.toHaveBeenCalled();
    expect(out.caption).toContain("Dê nỉ");
  });

  it("runs jobs for a user without an API key", async () => {
    const { user, project } = await seedProject({ withKey: false });
    registerHandler("script", async () => {});
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "script" } });
    expect(await runJob(job.id)).toBe("done");
  });

  it("tells the UI it is in offline mode", async () => {
    const { user, project } = await seedProject();
    const status = await getProjectStatus(user.id, project.id);
    expect(status).toMatchObject({ mockMedia: true, mediaMode: "offline" });
  });
});
