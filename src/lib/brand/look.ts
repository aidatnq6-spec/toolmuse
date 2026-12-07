import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { db } from "@/lib/db";
import { getObject } from "@/lib/storage";
import { FONTS_DIR, bundledFont, type BundledFont } from "./fonts";

export type FontUse = { family: string; files: string[]; drawFile: string };
export type BrandLook = {
  kitName: string;
  primary: string;
  accent: string;
  text: string;
  heading: FontUse;
  body: FontUse;
  logo: Buffer | null;
};

const FALLBACK_ID = "be-vietnam-pro";

function pickBundled(f: BundledFont, fontsDir: string): FontUse {
  for (const file of [f.regular, f.bold]) copyFileSync(join(FONTS_DIR, file), join(fontsDir, file));
  return { family: f.family, files: [f.regular, f.bold], drawFile: f.bold };
}

async function pickFont(ref: string, userId: string, fontsDir: string): Promise<FontUse> {
  const i = ref.indexOf(":");
  const kind = ref.slice(0, i);
  const id = ref.slice(i + 1);
  try {
    if (kind === "bundled") {
      const f = bundledFont(id);
      if (f) return pickBundled(f, fontsDir);
    } else if (kind === "upload") {
      const font = await db.brandFont.findFirst({ where: { id, userId } });
      if (font) {
        const file = `${font.id}${extname(font.storageKey) || ".ttf"}`;
        writeFileSync(join(fontsDir, file), await getObject(font.storageKey));
        return { family: font.family, files: [file], drawFile: file };
      }
    }
    console.warn(`[brand] font ${ref} not found, using Be Vietnam Pro`);
  } catch (e) {
    console.warn(`[brand] font ${ref} failed, using Be Vietnam Pro:`, e instanceof Error ? e.message : e);
  }
  return pickBundled(bundledFont(FALLBACK_ID)!, fontsDir);
}

/** Resolve a brand kit into colours, fonts (copied into fontsDir) and logo. Never throws. */
export async function loadBrandLook(kitId: string | null, userId: string, fontsDir: string): Promise<BrandLook | null> {
  if (!kitId) return null;
  try {
    const kit = await db.brandKit.findFirst({ where: { id: kitId, userId } });
    if (!kit) return null;
    mkdirSync(fontsDir, { recursive: true });
    const heading = await pickFont(kit.headingFont, userId, fontsDir);
    const body = await pickFont(kit.bodyFont, userId, fontsDir);
    let logo: Buffer | null = null;
    if (kit.logoKey) {
      try {
        logo = await getObject(kit.logoKey);
      } catch (e) {
        console.warn("[brand] logo missing:", e instanceof Error ? e.message : e);
      }
    }
    return { kitName: kit.name, primary: kit.primary, accent: kit.accent, text: kit.text, heading, body, logo };
  } catch (e) {
    console.warn("[brand] could not load kit:", e instanceof Error ? e.message : e);
    return null;
  }
}
