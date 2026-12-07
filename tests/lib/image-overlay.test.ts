import { describe, it, expect, afterAll } from "vitest";
import sharp from "sharp";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildOverlayAss, renderOverlay } from "@/lib/images/overlay";
import { hexToAss } from "@/lib/brand/kits";
import { FONTS_DIR, textWidth } from "@/lib/brand/fonts";
import type { BrandLook } from "@/lib/brand/look";

const LONG = "Đánh giá máy lọc nước Kangaroo mới nhất 2026 có đáng mua khô"; // 60 chars
const grey = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#808080" } }).png().toBuffer();

/** Mean absolute difference of the RGB pixels in a region (fractions of the image). */
async function delta(a: Buffer, b: Buffer, region: { left: number; top: number; width: number; height: number }) {
  const meta = await sharp(a).metadata();
  const r = {
    left: Math.round(region.left * meta.width!),
    top: Math.round(region.top * meta.height!),
    width: Math.round(region.width * meta.width!),
    height: Math.round(region.height * meta.height!),
  };
  const [x, y] = await Promise.all([a, b].map((buf) => sharp(buf).removeAlpha().extract(r).raw().toBuffer()));
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += Math.abs(x[i] - y[i]);
  return sum / x.length;
}

describe("buildOverlayAss", () => {
  it("wraps a long thumbnail title to at most two lines in Be Vietnam Pro", () => {
    const ass = buildOverlayAss({ purpose: "thumbnail", position: "giua", headline: LONG, subline: null }, [1920, 1080]);
    expect(ass).toContain("Be Vietnam Pro");
    const dialogue = ass.split("\n").find((l) => l.startsWith("Dialogue:"))!;
    expect(dialogue.split("\\N").length).toBeLessThanOrEqual(2);
  });

  it("balances wrapped lines so the last one is not a lone word", () => {
    const ass = buildOverlayAss({ purpose: "post", position: "duoi", headline: "Nước sạch mỗi ngày cho cả nhà", subline: null }, [1080, 1350]);
    const lines = ass.split("\n").find((l) => l.startsWith("Dialogue:"))!.split(",,").pop()!.split("\\N");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.at(-1)!.split(" ").length).toBeGreaterThan(1);
  });

  it("escapes braces so text cannot inject ASS tags", () => {
    const ass = buildOverlayAss({ purpose: "post", position: "duoi", headline: "Giá {sốc}", subline: null }, [1080, 1350]);
    expect(ass).not.toContain("{sốc}");
  });

  it("puts the ad CTA in its own boxed line at the bottom", () => {
    const ass = buildOverlayAss({ purpose: "ad", position: "tren", headline: "Lọc sạch 99%", subline: "Mua ngay" }, [1080, 1080]);
    expect(ass.split("\n").filter((l) => l.startsWith("Dialogue:"))).toHaveLength(2);
    expect(ass).toMatch(/Style: Cta,.*,3,/);
  });
});

describe("renderOverlay", () => {
  it("draws a long Vietnamese title on a thumbnail and keeps the size", async () => {
    const base = await grey(1920, 1080);
    const out = await renderOverlay(base, { purpose: "thumbnail", position: "giua", headline: LONG, subline: null });
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 1920, 1080]);
    expect(await delta(base, out, { left: 0, top: 0.35, width: 1, height: 0.3 })).toBeGreaterThan(1);
  }, 30_000);

  it("draws the CTA at the bottom of a tall ad", async () => {
    const base = await grey(1080, 1920);
    const out = await renderOverlay(base, { purpose: "ad", position: "tren", headline: LONG, subline: "Mua ngay" });
    expect(await sharp(out).metadata()).toMatchObject({ width: 1080, height: 1920 });
    expect(await delta(base, out, { left: 0, top: 0.8, width: 1, height: 0.2 })).toBeGreaterThan(1);
  }, 30_000);

  it("puts only the logo, top right, when there is no text", async () => {
    const base = await grey(1080, 1080);
    const logo = await sharp({ create: { width: 200, height: 100, channels: 4, background: "#ff0000" } }).png().toBuffer();
    const out = await renderOverlay(base, { purpose: "post", position: "duoi", headline: null, subline: null, logo });
    expect(await delta(base, out, { left: 0.5, top: 0, width: 0.5, height: 0.5 })).toBeGreaterThan(1);
    expect(await delta(base, out, { left: 0, top: 0.5, width: 1, height: 0.5 })).toBeLessThan(0.5);
  }, 30_000);

  it("crops an off-size base to the exact size of its aspect", async () => {
    const base = await grey(1000, 1000);
    const out = await renderOverlay(base, { purpose: "post", position: "duoi", headline: "Xin chào", subline: null, aspect: "4:5" });
    expect(await sharp(out).metadata()).toMatchObject({ width: 1080, height: 1350 });
  }, 30_000);
});

describe("with a brand look", () => {
  const fontsDir = mkdtempSync(join(tmpdir(), "muse-look-"));
  const mk = (family: string, file: string, drawFile: string): BrandLook["heading"] => ({ family, files: [file, drawFile], drawFile });
  for (const f of ["Montserrat-Regular.ttf", "Montserrat-Bold.ttf", "Lexend-Regular.ttf", "Lexend-Bold.ttf"]) copyFileSync(join(FONTS_DIR, f), join(fontsDir, f));
  const look: BrandLook = {
    kitName: "K",
    primary: "#112233",
    accent: "#F9B800",
    text: "#EEEEEE",
    heading: mk("Montserrat", "Montserrat-Regular.ttf", "Montserrat-Bold.ttf"),
    body: mk("Lexend", "Lexend-Regular.ttf", "Lexend-Bold.ttf"),
    logo: null,
  };
  const styleOf = (ass: string, name: string) => ass.split("\n").find((l) => l.startsWith(`Style: ${name},`))!.slice(7).split(",");
  const dialogue = (ass: string) => ass.split("\n").find((l) => l.startsWith("Dialogue:"))!.split(",,").pop()!;
  afterAll(() => rmSync(fontsDir, { recursive: true, force: true }));

  it("is unchanged without a look", () => {
    for (const purpose of ["thumbnail", "ad", "post"] as const) {
      const o = { purpose, position: "duoi" as const, headline: "Giảm 50% hôm nay", subline: "Mua ngay" };
      expect(buildOverlayAss(o, [1080, 1080], null)).toBe(buildOverlayAss(o, [1080, 1080]));
    }
  });

  it("uses heading font, white headline over the photo, and primary/text for the ad box", () => {
    const ass = buildOverlayAss({ purpose: "ad", position: "duoi", headline: "Giảm 50%", subline: "Mua ngay" }, [1080, 1080], look, fontsDir);
    expect(styleOf(ass, "Headline")[1]).toBe("Montserrat");
    expect(styleOf(ass, "Headline")[3]).toBe("&H00FFFFFF");
    expect(styleOf(ass, "Cta")[1]).toBe("Lexend");
    expect(styleOf(ass, "Cta")[5]).toBe(hexToAss(look.primary));
    expect(styleOf(ass, "Cta")[3]).toBe(hexToAss(look.text));
  });

  it("keeps the thumbnail headline white and uses the kit text colour only on the post box", () => {
    const dark = { ...look, text: "#111111" };
    const thumb = buildOverlayAss({ purpose: "thumbnail", position: "giua", headline: "Giảm 50%", subline: null }, [1920, 1080], dark, fontsDir);
    expect(styleOf(thumb, "Headline")[3]).toBe("&H00FFFFFF");
    const post = buildOverlayAss({ purpose: "post", position: "duoi", headline: "Nước sạch", subline: null }, [1080, 1350], dark, fontsDir);
    expect(styleOf(post, "Headline")[3]).toBe(hexToAss("#111111"));
  });

  it("colours the thumbnail's second line with the accent", () => {
    const ass = buildOverlayAss({ purpose: "thumbnail", position: "giua", headline: LONG, subline: null }, [1920, 1080], look, fontsDir);
    expect(dialogue(ass)).toContain(String.raw`{\c&H00B8F9&}`);
  });

  it("boxes a post in the primary colour at the same transparency", () => {
    const ass = buildOverlayAss({ purpose: "post", position: "duoi", headline: "Nước sạch", subline: null }, [1080, 1350], look, fontsDir);
    expect(styleOf(ass, "Headline")[5]).toBe("&H70332211");
    expect(styleOf(ass, "Headline")[6]).toBe("&H70332211");
  });

  it("fits a long thumbnail headline in a wide font inside the margins", () => {
    const ass = buildOverlayAss({ purpose: "thumbnail", position: "giua", headline: LONG, subline: null }, [1920, 1080], look, fontsDir);
    const size = Number(styleOf(ass, "Headline")[2]);
    const lines = dialogue(ass).replace(/\{[^}]*\}/g, "").split("\N");
    expect(lines.length).toBeLessThanOrEqual(2);
    for (const l of lines) expect(textWidth(join(fontsDir, look.heading.drawFile), l, size)).toBeLessThanOrEqual(0.88 * 1920);
  });

  it("falls back to the estimate when the font file is missing", () => {
    const missing = { ...look, heading: mk("Nope", "x.ttf", "x.ttf") };
    const o = { purpose: "post" as const, position: "duoi" as const, headline: "Nước sạch mỗi ngày", subline: null };
    expect(() => buildOverlayAss(o, [1080, 1350], missing, fontsDir)).not.toThrow();
  });

  it("renders with the kit's font and leaves no-look output byte-identical", async () => {
    const base = await grey(1080, 1080);
    const o = { purpose: "post" as const, position: "duoi" as const, headline: "Nước sạch mỗi ngày", subline: null };
    const a = await renderOverlay(base, o);
    const b = await renderOverlay(base, { ...o, look: null });
    expect(b.equals(a)).toBe(true);
    const c = await renderOverlay(base, { ...o, look, fontsDir });
    expect(c.equals(a)).toBe(false);
  }, 60_000);
});
