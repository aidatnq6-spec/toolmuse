import type { StepStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { signedUrl } from "@/lib/storage";
import type { ImageAspect, Purpose, TextPosition } from "@/lib/images/purposes";

export type ImageDTO = {
  id: string;
  index: number;
  status: StepStatus;
  headline: string | null;
  subline: string | null;
  /** This image's own position, else the set's. */
  textPosition: TextPosition;
  url?: string;
  downloadUrl?: string;
  /** Set when Google refused and OpenRouter drew the finished image. */
  via?: "openrouter";
  error?: string;
};

export type ImageSetDTO = {
  id: string;
  purpose: Purpose;
  prompt: string;
  aspectRatio: ImageAspect;
  count: number;
  withText: boolean;
  textPosition: TextPosition;
  status: StepStatus;
  error: string | null;
  updatedAt: string;
  images: ImageDTO[];
};

/** working: ideas or some image still being made; failed: nothing can come out without the user acting. */
export type SetState = "working" | "done" | "failed";
export type ImageSetSummary = { id: string; purpose: Purpose; prompt: string; createdAt: string; updatedAt: string; coverUrl: string | null; count: number; state: SetState };

/** The set as the "Tạo Ảnh" page polls it, or null when it is not the user's. */
export async function getImageSet(userId: string, id: string): Promise<ImageSetDTO | null> {
  const set = await db.imageSet.findFirst({ where: { id, userId }, include: { images: { orderBy: { index: "asc" } } } });
  if (!set) return null;
  const images = await Promise.all(
    set.images.map(async (img): Promise<ImageDTO> => ({
      id: img.id,
      index: img.index,
      status: img.status,
      headline: img.headline,
      subline: img.subline,
      textPosition: (img.textPosition ?? set.textPosition) as TextPosition,
      ...(img.outputKey ? { url: await signedUrl(img.outputKey), downloadUrl: await signedUrl(img.outputKey, 3600, `anh-${img.index + 1}.png`) } : {}),
      ...(img.status === "done" && img.via === "openrouter" ? { via: "openrouter" as const } : {}),
      ...(img.error ? { error: img.error } : {}),
    })),
  );
  return {
    id: set.id,
    purpose: set.purpose,
    prompt: set.prompt,
    aspectRatio: set.aspectRatio as ImageAspect,
    count: set.count,
    withText: set.withText,
    textPosition: set.textPosition as TextPosition,
    status: set.status,
    error: set.error,
    updatedAt: set.updatedAt.toISOString(),
    images,
  };
}

/** The user's sets, newest first, each with its first finished image as the cover. */
export async function listImageSets(userId: string): Promise<ImageSetSummary[]> {
  const sets = await db.imageSet.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { images: { orderBy: { index: "asc" }, select: { outputKey: true, status: true } } },
  });
  return Promise.all(
    sets.map(async (s) => {
      const cover = s.images.find((i) => i.outputKey)?.outputKey;
      const busy = (st: string) => st === "queued" || st === "running";
      const state: SetState =
        s.status === "failed" || (s.status === "done" && s.images.length > 0 && s.images.every((i) => i.status === "failed"))
          ? "failed"
          : busy(s.status) || s.images.some((i) => busy(i.status))
            ? "working"
            : "done";
      return {
      id: s.id,
      purpose: s.purpose,
      prompt: s.prompt,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
      coverUrl: cover ? await signedUrl(cover) : null,
      count: s.count,
      state,
      };
    }),
  );
}

/** The image with its set if the set belongs to the user, else null. */
export const getOwnedImage = (userId: string, imageId: string) =>
  db.generatedImage.findFirst({ where: { id: imageId, set: { userId } }, include: { set: true } });

export const IMAGE_BUSY = "Ảnh đang được tạo, vui lòng đợi";
