import type { BrandKit } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { signedUrl } from "@/lib/storage";

export type KitDTO = {
  id: string;
  name: string;
  isDefault: boolean;
  logoUrl: string | null;
  primary: string;
  accent: string;
  text: string;
  headingFont: string;
  bodyFont: string;
};

export type FontDTO = { id: string; family: string; fileName: string };

export async function kitView(kit: BrandKit): Promise<KitDTO> {
  return {
    id: kit.id,
    name: kit.name,
    isDefault: kit.isDefault,
    logoUrl: kit.logoKey ? await signedUrl(kit.logoKey, 3600) : null,
    primary: kit.primary,
    accent: kit.accent,
    text: kit.text,
    headingFont: kit.headingFont,
    bodyFont: kit.bodyFont,
  };
}

export async function listKits(userId: string): Promise<KitDTO[]> {
  const kits = await db.brandKit.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return Promise.all(kits.map(kitView));
}
