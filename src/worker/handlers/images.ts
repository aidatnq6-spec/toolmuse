import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { loadBrandLook } from "@/lib/brand/look";
import { env } from "@/lib/env";
import { googleClient } from "@/lib/google/client";
import { UserError } from "@/lib/google/errors";
import { generateStillImage } from "@/lib/google/still";
import { buildStillPrompt, generateIdeas, offlineIdeas, type IdeaInput } from "@/lib/images/ideas";
import { renderOverlay } from "@/lib/images/overlay";
import { IMAGE_SIZE, type ImageAspect, type Purpose, type TextPosition } from "@/lib/images/purposes";
import { enqueue } from "@/lib/jobs/queue";
import { mockStillImage } from "@/lib/media/mock";
import { withOpenRouterFallback } from "@/lib/openrouter/fallback";
import { generateImageOpenRouter } from "@/lib/openrouter/image";
import { deleteObject, getObject, imageSetKey, putObject } from "@/lib/storage";
import { registerHandler, type HandlerCtx } from "@/worker/runner";

const touchSet = (id: string) => db.imageSet.updateMany({ where: { id }, data: { updatedAt: new Date() } });
const dropKeys = (...keys: (string | null | undefined)[]) => Promise.all([...new Set(keys.filter(Boolean))].map((k) => deleteObject(k!).catch(() => {})));

/** One Gemini text call: `count` different ideas, then one image row and one image_gen job each. */
export async function handleImageIdeas(job: Job, ctx: HandlerCtx): Promise<void> {
  const set = await db.imageSet.findUnique({ where: { id: job.imageSetId ?? "" }, include: { assets: { select: { kind: true } } } });
  if (!set) return; // deleted meanwhile
  await db.imageSet.updateMany({ where: { id: set.id }, data: { status: "running", error: null } });
  const input: IdeaInput = {
    purpose: set.purpose as Purpose,
    prompt: set.prompt,
    count: set.count,
    withText: set.withText,
    position: set.textPosition as TextPosition,
    hasCharacter: set.assets.some((a) => a.kind === "character"),
    hasProduct: set.assets.some((a) => a.kind === "product"),
  };
  const ideas = env.MEDIA_MODE === "offline" ? offlineIdeas(input) : await generateIdeas(googleClient(ctx.apiKey), input);

  const created = await db.$transaction(async (tx) => {
    const res = await tx.imageSet.updateMany({ where: { id: set.id }, data: { status: "done" } });
    if (!res.count) return [];
    await tx.generatedImage.createMany({
      data: ideas.map((i, index) => ({ setId: set.id, index, idea: i.idea, headline: i.headline, subline: i.subline })),
      skipDuplicates: true,
    });
    return tx.generatedImage.findMany({ where: { setId: set.id, status: "queued" }, select: { id: true } });
  });
  for (const img of created) await enqueue({ userId: job.userId, imageSetId: set.id, imageId: img.id, type: "image_gen" });
}

async function loadImage(job: Job) {
  return db.generatedImage.findUnique({
    where: { id: job.imageId ?? "" },
    include: { set: { include: { assets: { orderBy: [{ kind: "asc" }, { order: "asc" }] } } } },
  });
}
type LoadedImage = NonNullable<Awaited<ReturnType<typeof loadImage>>>;

/** The final image for a drawing: text and/or logo burnt in. */
async function overlay(image: LoadedImage, base: Buffer): Promise<Buffer> {
  const set = image.set;
  const logoAsset = set.assets.find((a) => a.kind === "logo");
  const fontsDir = mkdtempSync(join(tmpdir(), "muse-brand-"));
  try {
    const look = await loadBrandLook(set.brandKitId, set.userId, fontsDir);
    return await renderOverlay(base, {
      purpose: set.purpose as Purpose,
      position: (image.textPosition ?? set.textPosition) as TextPosition,
      headline: set.withText ? image.headline : null,
      subline: set.withText ? image.subline : null,
      logo: set.useLogo ? (logoAsset ? await getObject(logoAsset.storageKey) : (look?.logo ?? null)) : null,
      aspect: set.aspectRatio as ImageAspect,
      look,
      fontsDir,
    });
  } finally {
    rmSync(fontsDir, { recursive: true, force: true });
  }
}

/** True when the set uses a brand kit that has a logo to put on the image. */
async function hasKitLogo(set: LoadedImage["set"]): Promise<boolean> {
  if (!set.useLogo || !set.brandKitId) return false;
  const kit = await db.brandKit.findFirst({ where: { id: set.brandKitId, userId: set.userId }, select: { logoKey: true } });
  return Boolean(kit?.logoKey);
}

/**
 * Stores the new keys on the image unless it (or its set) was deleted meanwhile; then the new files go too.
 * Returns false in that case.
 */
async function saveResult(image: LoadedImage, data: { baseKey: string; outputKey: string; via?: string | null }): Promise<boolean> {
  const res = await db.generatedImage.updateMany({ where: { id: image.id }, data: { ...data, status: "done", error: null } });
  if (!res.count) {
    await dropKeys(data.baseKey, data.outputKey);
    return false;
  }
  await touchSet(image.setId);
  return true;
}

/** Draws one image (no text from the model), then adds Muse's own text and logo. */
export async function handleImageGen(job: Job, ctx: HandlerCtx): Promise<void> {
  const image = await loadImage(job);
  if (!image) return; // deleted meanwhile
  const set = image.set;
  await db.generatedImage.updateMany({ where: { id: image.id }, data: { status: "running", error: null } });

  const aspect = set.aspectRatio as ImageAspect;
  const photos = set.assets.filter((a) => a.kind !== "logo"); // the logo is added afterwards, never drawn by the model
  const refs = await Promise.all(photos.map((a) => getObject(a.storageKey)));
  const prompt = buildStillPrompt(image, {
    purpose: set.purpose as Purpose,
    withText: set.withText,
    position: (image.textPosition ?? set.textPosition) as TextPosition,
    hasCharacter: photos.some((a) => a.kind === "character"),
    hasProduct: photos.some((a) => a.kind === "product"),
  });
  const { value: drawn, via } =
    env.MEDIA_MODE === "google"
      ? await withOpenRouterFallback(
          job.userId,
          () => generateStillImage(googleClient(ctx.apiKey), refs, prompt, aspect),
          (orKey) => generateImageOpenRouter(orKey, refs, prompt, aspect),
        )
      : { value: await mockStillImage(refs, image.index, aspect), via: "google" };
  const [w, h] = IMAGE_SIZE[aspect];
  const base = await sharp(drawn).rotate().resize(w, h, { fit: "cover", position: "attention" }).png().toBuffer();

  const baseKey = imageSetKey(job.userId, set.id, `images/${image.index}/base-${randomUUID()}.png`);
  await putObject(baseKey, base, "image/png");
  let outputKey = baseKey;
  if (set.withText || (set.useLogo && (set.assets.some((a) => a.kind === "logo") || (await hasKitLogo(set))))) {
    outputKey = imageSetKey(job.userId, set.id, `images/${image.index}/out-${randomUUID()}.png`);
    await putObject(outputKey, await overlay(image, base), "image/png");
  }
  if (await saveResult(image, { baseKey, outputKey, via: via === "openrouter" ? "openrouter" : null })) await dropKeys(image.baseKey, image.outputKey);
}

/** "Cập nhật chữ": only the text step, on the stored drawing; no Google call. */
export async function handleImageText(job: Job): Promise<void> {
  const image = await loadImage(job);
  if (!image) return; // deleted meanwhile
  if (!image.baseKey) throw new UserError("Ảnh chưa tạo xong, hãy bấm Tạo lại");
  await db.generatedImage.updateMany({ where: { id: image.id }, data: { status: "running", error: null } });
  const outputKey = imageSetKey(job.userId, image.setId, `images/${image.index}/out-${randomUUID()}.png`);
  await putObject(outputKey, await overlay(image, await getObject(image.baseKey)), "image/png");
  if (await saveResult(image, { baseKey: image.baseKey, outputKey }) && image.outputKey !== image.baseKey) await dropKeys(image.outputKey);
}

registerHandler("image_ideas", handleImageIdeas);
registerHandler("image_gen", handleImageGen);
registerHandler("image_text", (job) => handleImageText(job));
