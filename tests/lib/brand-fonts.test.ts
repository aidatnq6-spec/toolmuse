import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLED_FONTS, FONTS_DIR, VIETNAMESE_LETTERS, bundledFont, inspectFont, textWidth } from "@/lib/brand/fonts";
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
});
