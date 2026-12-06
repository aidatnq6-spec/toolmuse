import { db } from "@/lib/db";
import { signedUrl } from "@/lib/storage";
import { bundledFont } from "./fonts";
import type { BrandFontLink, BrandHandoff } from "./handoff-text";

export { brandPromptBlock, type BrandHandoff } from "./handoff-text";

const LINK_SECONDS = 3600;

async function fontLink(userId: string, ref: string, baseUrl: string): Promise<BrandFontLink> {
  const i = ref.indexOf(":");
  const kind = ref.slice(0, i);
  const id = ref.slice(i + 1);
  if (kind === "bundled") {
    const f = bundledFont(id);
    if (f) return { ten: f.family, link: `${baseUrl.replace(/\/$/, "")}/api/brand/fonts/bundled/${f.regular}` };
  } else if (kind === "upload") {
    const f = await db.brandFont.findFirst({ where: { id, userId } });
    if (f) return { ten: f.family, link: await signedUrl(f.storageKey, LINK_SECONDS) };
  }
  return { ten: "Be Vietnam Pro", link: `${baseUrl.replace(/\/$/, "")}/api/brand/fonts/bundled/BeVietnamPro-Regular.ttf` };
}

/** The kit as a hint for builds made outside the worker. Null when there is no kit (or it is gone); never throws. */
export async function brandHandoff(kitId: string | null, userId: string, baseUrl: string): Promise<BrandHandoff | null> {
  if (!kitId) return null;
  try {
    const kit = await db.brandKit.findFirst({ where: { id: kitId, userId } });
    if (!kit) return null;
    return {
      ten: kit.name,
      mau_chinh: kit.primary,
      mau_nhan: kit.accent,
      mau_chu: kit.text,
      font_tieu_de: await fontLink(userId, kit.headingFont, baseUrl),
      font_noi_dung: await fontLink(userId, kit.bodyFont, baseUrl),
      logo: kit.logoKey ? await signedUrl(kit.logoKey, LINK_SECONDS) : null,
    };
  } catch (e) {
    console.error("brand handoff failed", kitId, e instanceof Error ? e.message : e);
    return null;
  }
}
