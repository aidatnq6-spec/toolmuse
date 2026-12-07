import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { BUNDLED_FONTS, TEXT_CACHE_MAX, textCacheSize, FONTS_DIR, VIETNAMESE_LETTERS, bundledFont, inspectFont, textWidth } from "@/lib/brand/fonts";
import { cleanFamily } from "@/lib/brand/uploads";
import { latinOnlyFont, typographicFamilyFont } from "../helpers/fonts";

describe("brand fonts", () => {
  it("lists exactly 186 coverage letters", () => expect([...VIETNAMESE_LETTERS]).toHaveLength(186));
  for (const f of BUNDLED_FONTS)
    it(`${f.family} covers Vietnamese in both weights`, () => {
      for (const file of [f.regular, f.bold]) {
        const r = inspectFont(readFileSync(join(FONTS_DIR, file)));
        expect(r.missing).toEqual([]);
        expect(r.family).toBe(f.family);
      }
    });
  it("reports missing letters of a Latin-only font", () => {
    const r = inspectFont(latinOnlyFont());
    expect(r.missing).toContain("ẵ");
    expect(r.missing).not.toContain("a");
  });
  it("takes the name ID 1 family (what libass matches), not ID 16", () =>
    expect(inspectFont(typographicFamilyFont()).family).toBe("Zzq SemiBold"));
  it("refuses a file that is not a font", () =>
    expect(() => inspectFont(Buffer.from("xx"))).toThrow("Không đọc được file font"));
  it("measures wider text for a wider font", () => {
    const be = bundledFont("be-vietnam-pro")!,
      mo = bundledFont("montserrat")!;
    expect(textWidth(join(FONTS_DIR, mo.bold), "GIẢM GIÁ", 100)).toBeGreaterThan(0);
    expect(textWidth(join(FONTS_DIR, be.bold), "GIẢM GIÁ", 200)).toBeCloseTo(
      2 * textWidth(join(FONTS_DIR, be.bold), "GIẢM GIÁ", 100),
    );
  });
  it("keeps the measuring cache bounded when fonts are copied to fresh dirs", () => {
    const src = join(FONTS_DIR, "Lexend-Bold.ttf");
    const dir = mkdtempSync(join(tmpdir(), "muse-fc-"));
    try {
      for (let i = 0; i < TEXT_CACHE_MAX + 8; i++) {
        const copy = join(dir, `f${i}.ttf`);
        copyFileSync(src, copy);
        expect(textWidth(copy, "a", 10)).toBeGreaterThan(0);
      }
      expect(textCacheSize()).toBe(TEXT_CACHE_MAX);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("cleans family names that would break an ASS Style line", () => {
    const dirty = "  Zzq, {Bold}" + String.fromCharCode(92) + "x" + String.fromCharCode(1, 10) + " ";
    expect(cleanFamily(dirty, "a.ttf")).toBe("Zzq Boldx");
    expect(cleanFamily(",{}", "My Font.ttf")).toBe("My Font");
    expect(cleanFamily("", "{,}.otf")).toBe("Font");
  });
});
