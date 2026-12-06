import { z } from "zod";
import type { Prisma, BrandKit } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { UserError } from "@/lib/google/errors";
import { deleteObject } from "@/lib/storage";
import { bundledFont } from "./fonts";

export const MAX_KITS = 10;
const NOT_FOUND = "Không tìm thấy thương hiệu";

const hex = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "Mã màu không hợp lệ")
  .transform((s) => s.toUpperCase());

/** "bundled:<id>" or "upload:<BrandFont.id>". */
const fontRef = z.string().regex(/^(bundled|upload):.+$/, "Font không tồn tại");

export const KitInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  primary: hex,
  accent: hex,
  text: hex,
  headingFont: fontRef,
  bodyFont: fontRef,
});
export type KitInput = z.input<typeof KitInputSchema>;

/** "#RRGGBB" to ASS "&H00BBGGRR". */
export function hexToAss(h: string): string {
  const s = h.replace("#", "").toUpperCase();
  return `&H00${s.slice(4, 6)}${s.slice(2, 4)}${s.slice(0, 2)}`;
}

/** "#rrggbb" to ffmpeg "0xRRGGBB". */
export function hexToFfmpeg(h: string): string {
  return `0x${h.replace("#", "").toUpperCase()}`;
}

/** Lock the user row so concurrent kit changes for one user run one after another. */
async function lockUser(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

async function checkFonts(tx: Prisma.TransactionClient, userId: string, refs: string[]) {
  for (const ref of refs) {
    const i = ref.indexOf(":");
    const kind = ref.slice(0, i);
    const id = ref.slice(i + 1);
    const ok =
      kind === "bundled"
        ? !!bundledFont(id)
        : kind === "upload" && !!(await tx.brandFont.findFirst({ where: { id, userId }, select: { id: true } }));
    if (!ok) throw new UserError("Font không tồn tại");
  }
}

const isDuplicate = (e: unknown) => (e as { code?: string })?.code === "P2002";

async function owned(tx: Prisma.TransactionClient, userId: string, kitId: string) {
  const kit = await tx.brandKit.findFirst({ where: { id: kitId, userId } });
  if (!kit) throw new UserError(NOT_FOUND);
  return kit;
}

export async function createKit(userId: string, raw: KitInput): Promise<BrandKit> {
  const input = KitInputSchema.parse(raw);
  try {
    return await db.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const count = await tx.brandKit.count({ where: { userId } });
      if (count >= MAX_KITS) throw new UserError(`Tối đa ${MAX_KITS} thương hiệu`);
      await checkFonts(tx, userId, [input.headingFont, input.bodyFont]);
      return tx.brandKit.create({ data: { ...input, userId, isDefault: count === 0 } });
    });
  } catch (e) {
    if (isDuplicate(e)) throw new UserError("Tên thương hiệu đã có");
    throw e;
  }
}

export async function updateKit(userId: string, kitId: string, raw: KitInput): Promise<BrandKit> {
  const input = KitInputSchema.parse(raw);
  try {
    return await db.$transaction(async (tx) => {
      await lockUser(tx, userId);
      await owned(tx, userId, kitId);
      await checkFonts(tx, userId, [input.headingFont, input.bodyFont]);
      return tx.brandKit.update({ where: { id: kitId }, data: input });
    });
  } catch (e) {
    if (isDuplicate(e)) throw new UserError("Tên thương hiệu đã có");
    throw e;
  }
}

export async function setDefaultKit(userId: string, kitId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockUser(tx, userId);
    await owned(tx, userId, kitId);
    await tx.brandKit.updateMany({ where: { userId, isDefault: true, id: { not: kitId } }, data: { isDefault: false } });
    await tx.brandKit.update({ where: { id: kitId }, data: { isDefault: true } });
  });
}

export async function deleteKit(userId: string, kitId: string): Promise<void> {
  const logoKey = await db.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const kit = await owned(tx, userId, kitId);
    await tx.brandKit.delete({ where: { id: kitId } });
    if (kit.isDefault) {
      const next = await tx.brandKit.findFirst({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
      if (next) await tx.brandKit.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return kit.logoKey;
  });
  if (logoKey) {
    try {
      await deleteObject(logoKey);
    } catch (e) {
      console.error("brand kit logo delete failed", logoKey, e instanceof Error ? e.message : e);
    }
  }
}

/** Form field to kit id: undefined = the user's default (or none), null = explicitly no kit, string = an owned kit. */
export async function resolveKitChoice(userId: string, raw: unknown): Promise<string | null> {
  if (raw === undefined) {
    const k = await db.brandKit.findFirst({ where: { userId, isDefault: true }, select: { id: true } });
    return k?.id ?? null;
  }
  if (raw === null) return null;
  if (typeof raw !== "string") throw new UserError(NOT_FOUND);
  const k = await db.brandKit.findFirst({ where: { id: raw, userId }, select: { id: true } });
  if (!k) throw new UserError(NOT_FOUND);
  return k.id;
}
