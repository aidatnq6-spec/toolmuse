import { randomUUID } from "node:crypto";
import type { BrandFont } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { UserError } from "@/lib/google/errors";
import { brandKey, deleteObject, putObject } from "@/lib/storage";
import { inspectFont } from "./fonts";
import { FONT_NOT_FOUND } from "./respond";

export const MAX_FONTS = 10;
export const MAX_FONT_BYTES = 5 * 1024 * 1024;

/** Family names go into ASS Style lines: drop the characters that would break them. */
export function cleanFamily(family: string, fileName: string): string {
  const clean = (s: string) => s.replace(/[,{}\\\u0000-\u001f\u007f]/g, "").trim();
  return clean(family) || clean(fileName.replace(/\.[^.]+$/, "")) || "Font";
}

export async function createFont(userId: string, file: { name: string; bytes: Buffer }): Promise<BrandFont> {
  if (file.bytes.length > MAX_FONT_BYTES) throw new UserError("Font quá lớn (tối đa 5 MB)");
  const ext = /\.(ttf|otf)$/i.exec(file.name)?.[1].toLowerCase();
  if (!ext) throw new UserError("Chỉ nhận font .ttf hoặc .otf");
  const { family, missing } = inspectFont(file.bytes);
  if (missing.length) throw new UserError(`Font thiếu chữ: ${missing.slice(0, 10).join(", ")}`);

  const id = randomUUID();
  const storageKey = brandKey(userId, `fonts/${id}.${ext}`);
  // The user row stays locked so two uploads cannot both slip under the limit; a failed upload rolls the row back.
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${userId} FOR UPDATE`;
    if ((await tx.brandFont.count({ where: { userId } })) >= MAX_FONTS) throw new UserError(`Tối đa ${MAX_FONTS} font tải lên`);
    const font = await tx.brandFont.create({ data: { id, userId, family: cleanFamily(family, file.name), storageKey, fileName: file.name } });
    await putObject(storageKey, file.bytes, ext === "otf" ? "font/otf" : "font/ttf");
    return font;
  });
}

export async function deleteFont(userId: string, fontId: string): Promise<void> {
  const storageKey = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const font = await tx.brandFont.findFirst({ where: { id: fontId, userId } });
    if (!font) throw new UserError(FONT_NOT_FOUND);
    const ref = `upload:${fontId}`;
    const kit = await tx.brandKit.findFirst({ where: { userId, OR: [{ headingFont: ref }, { bodyFont: ref }] }, select: { name: true } });
    if (kit) throw new UserError(`Font đang dùng trong thương hiệu ${kit.name}`);
    await tx.brandFont.delete({ where: { id: fontId } });
    return font.storageKey;
  });
  try {
    await deleteObject(storageKey);
  } catch (e) {
    console.error("brand font delete failed", storageKey, e instanceof Error ? e.message : e);
  }
}
