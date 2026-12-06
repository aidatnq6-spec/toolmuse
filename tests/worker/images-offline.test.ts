import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

vi.hoisted(() => {
  process.env.MEDIA_MODE = "offline";
});
const generateContent = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));

import "@/worker/handlers/images";
import { runJob } from "@/worker/runner";
import { db } from "@/lib/db";
import { stopQueue } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(resetDb);

describe("image sets in MEDIA_MODE=offline", () => {
  it("makes ideas and images without a Google key or any Google call", async () => {
    const { user } = await authedUser();
    const set = await db.imageSet.create({
      data: { userId: user.id, purpose: "ad", prompt: "Máy lọc nước Kangaroo giá tốt", aspectRatio: "1:1", count: 3, withText: true, textPosition: "tren" },
    });
    expect(await runJob((await db.job.create({ data: { userId: user.id, type: "image_ideas", imageSetId: set.id } })).id)).toBe("done");
    for (const j of await db.job.findMany({ where: { type: "image_gen" } })) expect(await runJob(j.id)).toBe("done");
    const images = await db.generatedImage.findMany({ where: { setId: set.id } });
    expect(images).toHaveLength(3);
    expect(images.every((i) => i.status === "done" && i.outputKey && i.headline)).toBe(true);
    expect(generateContent).not.toHaveBeenCalled();
  }, 60_000);
});
