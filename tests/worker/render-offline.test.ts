import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.hoisted(() => {
  process.env.MEDIA_MODE = "offline";
});
const generateContent = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));

import { handleRender } from "@/worker/handlers/render";
import { db } from "@/lib/db";
import { putObject, projectKey } from "@/lib/storage";
import { runFfmpeg } from "@/lib/media/ffmpeg";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes } from "../helpers/fixtures";

let stop: () => Promise<void>;
const dir = mkdtempSync(join(tmpdir(), "muse-rto-"));
let clip: Buffer;

beforeAll(async () => {
  stop = await startFakeS3();
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=24:duration=2", "-f", "lavfi", "-i", "sine=duration=2", "-shortest", "-pix_fmt", "yuv420p", join(dir, "c.mp4")]);
  clip = readFileSync(join(dir, "c.mp4"));
}, 60_000);
afterAll(() => stop());
beforeEach(async () => {
  await resetDb();
  generateContent.mockReset();
});

describe("handleRender in MEDIA_MODE=offline", () => {
  it("renders with rule-based keytext and never calls Gemini", async () => {
    const { user, project } = await seedProject({ sceneCount: 1 });
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "img", videoStatus: "done", dialogue: "Chỉ còn 99k hôm nay" });
    const key = projectKey(user.id, project.id, "scenes/0/video.mp4");
    await putObject(key, clip, "video/mp4");
    await db.scene.update({ where: { id: scene.id }, data: { videoKey: key } });
    await db.render.create({ data: { projectId: project.id, settings: { keytext: true } } });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
    await handleRender(job, { apiKey: "" });
    expect((await db.render.findFirstOrThrow()).status).toBe("done");
    expect(generateContent).not.toHaveBeenCalled();
  }, 120_000);
});
