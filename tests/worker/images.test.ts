import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

const generateContent = vi.fn();
const { orImage } = vi.hoisted(() => ({ orImage: vi.fn() }));
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { generateContent } }) }));
vi.mock("@/lib/openrouter/image", () => ({ generateImageOpenRouter: orImage }));

import sharp from "sharp";
import "@/worker/handlers/images";
import { runJob } from "@/worker/runner";
import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { MSG } from "@/lib/google/errors";
import { stopQueue } from "@/lib/jobs/queue";
import { createKit } from "@/lib/brand/kits";
import { brandKey, getObject, headObject, imageSetKey, listOlderThan, putObject } from "@/lib/storage";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(async () => {
  await resetDb();
  generateContent.mockReset();
  orImage.mockReset();
});

const photo = (color: string, w = 800, h = 600) => sharp({ create: { width: w, height: h, channels: 3, background: color } }).png().toBuffer();
const imageRes = async () => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: (await photo("#336699")).toString("base64") } }] } }] });
const ideasRes = (n: number) => ({
  text: JSON.stringify({ ideas: Array.from({ length: n }, (_, i) => ({ idea: `Cảnh ${i + 1}`, headline: `Tiêu đề ${i + 1}`, subline: "Mua ngay" })) }),
});
type Req = { contents: { parts: { text?: string; inlineData?: unknown }[] }[] | string; config: { imageConfig?: { aspectRatio: string } } };

async function seedSet(opts: { purpose?: "post" | "ad" | "thumbnail"; aspectRatio?: string; withText?: boolean; count?: number; photos?: ("character" | "product" | "logo")[] } = {}) {
  const { user } = await authedUser();
  await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
  const set = await db.imageSet.create({
    data: {
      userId: user.id,
      purpose: opts.purpose ?? "thumbnail",
      prompt: "Review máy lọc nước",
      aspectRatio: opts.aspectRatio ?? "16:9",
      count: opts.count ?? 3,
      withText: opts.withText ?? true,
      textPosition: "giua",
    },
  });
  for (const [order, kind] of (opts.photos ?? []).entries()) {
    const storageKey = imageSetKey(user.id, set.id, `ref/${kind}-${order}.png`);
    await putObject(storageKey, await photo(kind === "logo" ? "#ff0000" : "#00ff00", 200, 200), "image/png");
    await db.imageSetAsset.create({ data: { setId: set.id, kind, storageKey, mime: "image/png", order } });
  }
  return { user, set };
}

async function seedImage(setId: string, data: { headline?: string | null; baseKey?: string; outputKey?: string; status?: "queued" | "done"; via?: string } = {}) {
  return db.generatedImage.create({ data: { setId, index: 0, idea: "Người cầm ly nước", headline: data.headline ?? null, status: data.status ?? "queued", baseKey: data.baseKey, outputKey: data.outputKey, via: data.via } });
}

const job = (userId: string, type: "image_ideas" | "image_gen" | "image_text", imageSetId: string, imageId?: string) =>
  db.job.create({ data: { userId, type, imageSetId, imageId } });

describe("image_ideas", () => {
  it("makes one image row and one image_gen job per requested image, even when Gemini returns fewer ideas", async () => {
    const { user, set } = await seedSet({ count: 4 });
    generateContent.mockResolvedValue(ideasRes(2));
    expect(await runJob((await job(user.id, "image_ideas", set.id)).id)).toBe("done");
    const images = await db.generatedImage.findMany({ where: { setId: set.id }, orderBy: { index: "asc" } });
    expect(images.map((i) => i.index)).toEqual([0, 1, 2, 3]);
    expect(images[0].headline).toBe("Tiêu đề 1");
    expect(images[2].idea).toContain("biến thể");
    expect(await db.job.count({ where: { type: "image_gen", imageSetId: set.id } })).toBe(4);
    expect((await db.imageSet.findUniqueOrThrow({ where: { id: set.id } })).status).toBe("done");
  });
});

describe("image_gen", () => {
  it("draws a thumbnail at 16:9 from character/product photos only, then burns the title in", async () => {
    const { user, set } = await seedSet({ photos: ["character", "product", "logo"] });
    const image = await seedImage(set.id, { headline: "Lọc sạch thật không?" });
    generateContent.mockResolvedValue(await imageRes());
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");

    const req = generateContent.mock.calls[0][0] as Req;
    expect(req.config.imageConfig).toEqual({ aspectRatio: "16:9" });
    const parts = (req.contents as Exclude<Req["contents"], string>)[0].parts;
    expect(parts.filter((p) => p.inlineData)).toHaveLength(2);

    const after = await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } });
    expect(after.status).toBe("done");
    expect(after.baseKey).toBeTruthy();
    expect(after.outputKey).not.toBe(after.baseKey);
    expect(await headObject(after.baseKey!)).not.toBeNull();
    expect(await sharp(await getObject(after.outputKey!)).metadata()).toMatchObject({ format: "png", width: 1920, height: 1080 });
  }, 30_000);

  it("keeps the drawing itself as the result for a post without text or logo, even with no photos", async () => {
    const { user, set } = await seedSet({ purpose: "post", aspectRatio: "4:5", withText: false });
    const image = await seedImage(set.id);
    generateContent.mockResolvedValue(await imageRes());
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");
    const parts = (generateContent.mock.calls[0][0] as { contents: { parts: { inlineData?: unknown }[] }[] }).contents[0].parts;
    expect(parts.filter((p) => p.inlineData)).toHaveLength(0);
    const after = await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } });
    expect(after.outputKey).toBe(after.baseKey);
    expect(await sharp(await getObject(after.baseKey!)).metadata()).toMatchObject({ width: 1080, height: 1350 });
  }, 30_000);

  it("fails only the blocked image, with Google's reason", async () => {
    const { user, set } = await seedSet();
    const image = await seedImage(set.id);
    const other = await db.generatedImage.create({ data: { setId: set.id, index: 1, idea: "khác", status: "done" } });
    generateContent.mockResolvedValue({ candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [] } }] });
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("failed");
    expect(await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } })).toMatchObject({ status: "failed", error: MSG.blockedScene });
    expect((await db.generatedImage.findUniqueOrThrow({ where: { id: other.id } })).status).toBe("done");
  });

  it("stops quietly when the set was deleted, before or during the job, leaving no files", async () => {
    const { user, set } = await seedSet();
    const image = await seedImage(set.id);
    const queued = await job(user.id, "image_gen", set.id, image.id);
    generateContent.mockImplementation(async () => {
      await db.imageSet.delete({ where: { id: set.id } });
      return imageRes();
    });
    await expect(runJob(queued.id)).resolves.toBeDefined();
    const tomorrow = new Date(Date.now() + 86_400_000);
    expect(await listOlderThan(imageSetKey(user.id, set.id, ""), tomorrow)).toEqual([]);
    expect(await runJob(queued.id)).toBe("skipped");
  }, 30_000);
});

describe("image_gen with an OpenRouter key", () => {
  const OR_KEY = "sk-or-v1-abcdefghijklmnopqrstuvwxyz0001";

  it("falls back to OpenRouter on Google quota and marks the image", async () => {
    const { user, set } = await seedSet({ photos: ["character", "product", "logo"] });
    await saveUserKey(user.id, OR_KEY, "openrouter");
    const image = await seedImage(set.id, { headline: "Lọc sạch thật không?" });
    generateContent.mockRejectedValue(Object.assign(new Error("quota"), { status: 429 }));
    orImage.mockResolvedValue(await photo("#996633"));
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");

    expect(orImage).toHaveBeenCalledTimes(1);
    const [key, refs, prompt, aspect] = orImage.mock.calls[0];
    expect([key, (refs as Buffer[]).length, typeof prompt, aspect]).toEqual([OR_KEY, 2, "string", "16:9"]);
    expect(await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } })).toMatchObject({ status: "done", via: "openrouter" });
  }, 30_000);

  it("a Google redraw clears the OpenRouter mark", async () => {
    const { user, set } = await seedSet();
    await saveUserKey(user.id, OR_KEY, "openrouter");
    const image = await seedImage(set.id, { via: "openrouter" });
    generateContent.mockResolvedValue(await imageRes());
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");
    expect(orImage).not.toHaveBeenCalled();
    expect((await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } })).via).toBeNull();
  }, 30_000);
});

describe("image_text", () => {
  it("re-draws only the text on the stored drawing, without Google, replacing the old result", async () => {
    const { user, set } = await seedSet({ purpose: "ad", aspectRatio: "1:1" });
    const baseKey = imageSetKey(user.id, set.id, "base-old.png");
    const outputKey = imageSetKey(user.id, set.id, "out-old.png");
    await putObject(baseKey, await photo("#336699", 1080, 1080), "image/png");
    await putObject(outputKey, await photo("#000000", 1080, 1080), "image/png");
    const image = await seedImage(set.id, { headline: "Giảm 30%", baseKey, outputKey, status: "queued" });

    expect(await runJob((await job(user.id, "image_text", set.id, image.id)).id)).toBe("done");
    expect(generateContent).not.toHaveBeenCalled();
    const after = await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } });
    expect(after).toMatchObject({ status: "done", baseKey });
    expect(after.outputKey).not.toBe(outputKey);
    expect(await headObject(outputKey)).toBeNull();
    expect(await sharp(await getObject(after.outputKey!)).metadata()).toMatchObject({ width: 1080, height: 1080 });
  }, 30_000);
});

describe("image_gen with a brand kit", () => {
  const kitInput = { name: "K", primary: "#112233", accent: "#F9B800", text: "#FFFFFF", headingFont: "bundled:montserrat", bodyFont: "bundled:lexend" };
  const solid = (r: number, g: number, b: number) => sharp({ create: { width: 400, height: 400, channels: 4, background: { r, g, b, alpha: 1 } } }).png().toBuffer();

  async function kitSet(opts: { useLogo?: boolean; ownLogo?: boolean } = {}) {
    const { user, set } = await seedSet({ purpose: "post", aspectRatio: "1:1", withText: false });
    const kit = await createKit(user.id, kitInput);
    const logoKey = brandKey(user.id, "logo/k.png");
    await putObject(logoKey, await solid(255, 0, 0), "image/png");
    await db.brandKit.update({ where: { id: kit.id }, data: { logoKey } });
    await db.imageSet.update({ where: { id: set.id }, data: { brandKitId: kit.id, useLogo: opts.useLogo ?? true } });
    if (opts.ownLogo) {
      const storageKey = imageSetKey(user.id, set.id, "ref/logo-0.png");
      await putObject(storageKey, await solid(0, 0, 255), "image/png");
      await db.imageSetAsset.create({ data: { setId: set.id, kind: "logo", storageKey, mime: "image/png", order: 0 } });
    }
    const image = await seedImage(set.id);
    generateContent.mockResolvedValue(await imageRes());
    return { user, set, image };
  }

  /** Mean [r, g, b] of the top-right corner of the stored result. */
  async function corner(key: string) {
    const { data } = await sharp(await getObject(key)).extract({ left: 880, top: 40, width: 100, height: 100 }).removeAlpha().resize(1, 1).raw().toBuffer({ resolveWithObject: true });
    return [data[0], data[1], data[2]];
  }

  it("adds the kit logo, so a text-less set still gets an overlaid result", async () => {
    const { user, set, image } = await kitSet();
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");
    const after = await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } });
    expect(after.outputKey).not.toBe(after.baseKey);
    const [r, , b] = await corner(after.outputKey!);
    expect(r).toBeGreaterThan(b + 80);
  }, 60_000);

  it("leaves the kit logo off when useLogo is false", async () => {
    const { user, set, image } = await kitSet({ useLogo: false });
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");
    const after = await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } });
    expect(after.outputKey).toBe(after.baseKey);
  }, 60_000);

  it("leaves the set's own logo off too when useLogo is false", async () => {
    const { user, set, image } = await kitSet({ useLogo: false, ownLogo: true });
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");
    const after = await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } });
    expect(after.outputKey).toBe(after.baseKey);
  }, 60_000);

  it("the set's own logo wins over the kit logo", async () => {
    const { user, set, image } = await kitSet({ ownLogo: true });
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");
    const after = await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } });
    const [r, , b] = await corner(after.outputKey!);
    expect(b).toBeGreaterThan(r + 80);
  }, 60_000);

  it("still makes the image when the kit was deleted", async () => {
    const { user, set, image } = await kitSet();
    await db.brandKit.deleteMany({});
    expect(await runJob((await job(user.id, "image_gen", set.id, image.id)).id)).toBe("done");
    expect((await db.imageSet.findUniqueOrThrow({ where: { id: set.id } })).brandKitId).toBeNull();
  }, 60_000);

  it("image_text burns the text and kit logo into the stored drawing", async () => {
    const { user, set, image } = await kitSet();
    await db.imageSet.update({ where: { id: set.id }, data: { withText: true } });
    const baseKey = imageSetKey(user.id, set.id, "base-k.png");
    await putObject(baseKey, await photo("#336699", 1080, 1080), "image/png");
    await db.generatedImage.update({ where: { id: image.id }, data: { headline: "Giảm 30%", baseKey, outputKey: baseKey } });
    expect(await runJob((await job(user.id, "image_text", set.id, image.id)).id)).toBe("done");
    const after = await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } });
    expect(after.status).toBe("done");
    const [r, , b] = await corner(after.outputKey!);
    expect(r).toBeGreaterThan(b + 80);
  }, 60_000);
});
