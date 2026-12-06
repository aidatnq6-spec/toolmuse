import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { buildOverlayAss, renderOverlay } from "@/lib/images/overlay";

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
