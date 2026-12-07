import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { hexToAss } from "@/lib/brand/kits";
import type { BrandLook, FontUse } from "@/lib/brand/look";
import { FONTS_DIR, textWidth } from "@/lib/brand/fonts";
import { runFfmpeg } from "@/lib/media/ffmpeg";
import { SUBTITLE_FONT } from "@/lib/media/subtitles";
import { IMAGE_SIZE, type ImageAspect, type Purpose, type TextPosition } from "@/lib/images/purposes";

/** Safe margin on each side, as a share of the width. */
const MARGIN = 0.06;
/** Bold Be Vietnam Pro averages about this many font-sizes per character (diacritics included). */
const CHAR_W = 0.56;

export type OverlayText = { purpose: Purpose; position: TextPosition; headline: string | null; subline: string | null };

/** Headline look per purpose: start size (share of the shorter side), max lines, colours. ASS colours are &HAABBGGRR. */
const LOOK: Record<Purpose, { size: number; lines: number; primary: string; outline: string; back: string; border: 1 | 3; outlinePx: number }> = {
  thumbnail: { size: 0.15, lines: 2, primary: "&H00FFFFFF", outline: "&H00000000", back: "&H96000000", border: 1, outlinePx: 0.09 },
  ad: { size: 0.085, lines: 3, primary: "&H00FFFFFF", outline: "&H00000000", back: "&H80000000", border: 1, outlinePx: 0.07 },
  post: { size: 0.06, lines: 3, primary: "&H00FFFFFF", outline: "&H70000000", back: "&H70000000", border: 3, outlinePx: 0.12 },
};
const ALIGN: Record<TextPosition, number> = { tren: 8, giua: 5, duoi: 2 };
/** Thumbnail second line in yellow, like the video subtitles. */
const YELLOW = String.raw`{\c&H00D7FF&}`;

const escapeAss = (s: string) => s.replace(/[{}]/g, (c) => (c === "{" ? "(" : ")")).replace(/\\/g, "/").replace(/\s+/g, " ").trim();

/** Greedy word wrap to `maxChars`; a single long word stays on its own line. */
function wrap(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && line.length + 1 + word.length > maxChars) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/** Same line count as the greedy wrap but evened out, so no line ends as a lone word. */
function balance(text: string, maxChars: number): string[] {
  const greedy = wrap(text, maxChars);
  if (greedy.length < 2) return greedy;
  for (let target = Math.ceil(text.length / greedy.length); target < maxChars; target++) {
    const lines = wrap(text, target);
    if (lines.length <= greedy.length) return lines;
  }
  return greedy;
}

/** Pixel width of a line at a size, in the font that will draw it. */
type Measure = (line: string, size: number) => number;

/** Measures with the real font file; null when it cannot be read, so the caller falls back to the CHAR_W estimate. */
function measurer(use: FontUse, fontsDir: string | undefined): Measure | null {
  if (!fontsDir) return null;
  const file = join(fontsDir, use.drawFile);
  try {
    textWidth(file, "a", 10);
  } catch {
    return null;
  }
  return (line, size) => {
    try {
      return textWidth(file, line, size);
    } catch {
      return line.length * size * CHAR_W;
    }
  };
}

/** Largest size (shrinking 8% a step) at which the text fits in `maxLines` lines across the usable width. */
function fit(text: string, startSize: number, usableWidth: number, maxLines: number, measure: Measure | null = null): { size: number; lines: string[] } {
  let size = startSize;
  for (;;) {
    const perChar = measure ? measure(text, size) / Math.max(1, text.length) : size * CHAR_W;
    const maxChars = Math.max(4, Math.floor(usableWidth / perChar));
    const lines = balance(text, maxChars);
    const fits = measure ? Math.max(...lines.map((l) => measure(l, size))) <= usableWidth : Math.max(...lines.map((l) => l.length)) <= maxChars;
    if ((lines.length <= maxLines && fits) || size < 18) return { size: Math.round(size), lines };
    size *= 0.92;
  }
}

const style = (name: string, font: string, size: number, primary: string, outline: string, back: string, border: number, outlinePx: number, align: number, marginH: number, marginV: number) =>
  `Style: ${name},${font},${size},${primary},${primary},${outline},${back},-1,0,0,0,100,100,0,0,${border},${outlinePx},0,${align},${marginH},${marginH},${marginV},1`;

/** ASS for one still image: the headline (and an ad's CTA box at the bottom). */
export function buildOverlayAss(o: OverlayText, [width, height]: [number, number], brand: BrandLook | null = null, fontsDir?: string): string {
  const short = Math.min(width, height);
  const marginH = Math.round(width * MARGIN);
  const usable = width - 2 * marginH;
  const marginV = Math.round(height * MARGIN);
  const look = LOOK[o.purpose];
  const rgb = (hex: string) => hexToAss(hex).slice(4); // BBGGRR
  const headFont = brand?.heading.family ?? SUBTITLE_FONT;
  const bodyFont = brand?.body.family ?? SUBTITLE_FONT;
  // The kit text colour is text ON its primary fill, so only the post box uses it; headlines over the photo stay white.
  const textColour = brand && o.purpose === "post" ? hexToAss(brand.text) : look.primary;
  // A kit's post box is its primary colour at the same transparency as today's black box.
  const boxColour = brand && o.purpose === "post" ? `&H70${rgb(brand.primary)}` : look.outline;
  const backColour = brand && o.purpose === "post" ? boxColour : look.back;
  const highlight = brand ? String.raw`{\c&H${rgb(brand.accent)}&}` : YELLOW;
  const styles: string[] = [];
  const events: string[] = [];
  const end = "0:00:10.00";

  const headline = o.headline ? escapeAss(o.headline) : "";
  if (headline) {
    const { size, lines } = fit(headline, short * look.size, usable, look.lines, brand ? measurer(brand.heading, fontsDir) : null);
    const outlinePx = Math.max(2, Math.round(size * look.outlinePx));
    styles.push(style("Headline", headFont, size, textColour, boxColour, backColour, look.border, outlinePx, ALIGN[o.position], marginH, marginV));
    const text = lines.map((l, i) => (o.purpose === "thumbnail" && i === 1 ? `${highlight}${l}` : l)).join("\\N");
    events.push(`Dialogue: 0,0:00:00.00,${end},Headline,,0,0,0,,${text}`);
  }

  const subline = o.purpose === "ad" && o.subline ? escapeAss(o.subline) : "";
  if (subline) {
    const { size, lines } = fit(subline, short * 0.06, usable, 1, brand ? measurer(brand.body, fontsDir) : null);
    // Opaque orange box (BorderStyle 3 fills with OutlineColour), always at the bottom.
    const box = brand ? hexToAss(brand.primary) : "&H00256CF0";
    styles.push(style("Cta", bodyFont, size, brand ? hexToAss(brand.text) : "&H00FFFFFF", box, box, 3, Math.round(size * 0.45), 2, marginH, Math.round(marginV * 1.4)));
    events.push(`Dialogue: 0,0:00:00.00,${end},Cta,,0,0,0,,${lines.join("\\N")}`);
  }

  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...styles,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
  ].join("\n") + "\n";
}

/** The listed aspect closest to the image's own shape. */
async function aspectOf(image: Buffer): Promise<ImageAspect> {
  const { width = 1, height = 1 } = await sharp(image).metadata();
  const ratio = width / height;
  return (Object.keys(IMAGE_SIZE) as ImageAspect[]).reduce((best, a) => {
    const [w, h] = IMAGE_SIZE[a];
    const [bw, bh] = IMAGE_SIZE[best];
    return Math.abs(w / h - ratio) < Math.abs(bw / bh - ratio) ? a : best;
  });
}

/**
 * Final image: `base` cover-cropped to its aspect's exact size, the text burnt in with the bundled fonts
 * (Vietnamese diacritics always right), and the logo top right at ≤ 18% width. PNG.
 */
export async function renderOverlay(base: Buffer, o: OverlayText & { logo?: Buffer | null; aspect?: ImageAspect; look?: BrandLook | null; fontsDir?: string }): Promise<Buffer> {
  const [width, height] = IMAGE_SIZE[o.aspect ?? (await aspectOf(base))];
  const sized = await sharp(base).rotate().resize(width, height, { fit: "cover", position: "attention" }).png().toBuffer();
  const hasText = Boolean(o.headline?.trim() || (o.purpose === "ad" && o.subline?.trim()));
  if (!hasText && !o.logo) return sized;

  // Relative names only: filter arguments must never contain Windows drive paths.
  const dir = mkdtempSync(join(tmpdir(), "muse-img-"));
  try {
    cpSync(FONTS_DIR, join(dir, "fonts"), { recursive: true });
    if (o.look && o.fontsDir && existsSync(o.fontsDir)) {
      for (const file of new Set([...o.look.heading.files, ...o.look.body.files])) {
        if (existsSync(join(o.fontsDir, file))) cpSync(join(o.fontsDir, file), join(dir, "fonts", file));
      }
    }
    writeFileSync(join(dir, "base.png"), sized);
    const inputs = ["-i", "base.png"];
    const chain: string[] = [];
    let last = "0:v";
    if (hasText) {
      writeFileSync(join(dir, "text.ass"), buildOverlayAss(o, [width, height], o.look ?? null, o.fontsDir));
      chain.push(`[${last}]ass=text.ass:fontsdir=fonts[t]`);
      last = "t";
    }
    if (o.logo) {
      writeFileSync(join(dir, "logo.png"), await sharp(o.logo).png().toBuffer());
      inputs.push("-i", "logo.png");
      const m = Math.round(width * 0.04);
      chain.push(`[1:v]scale=w=${Math.round(width * 0.18)}:h=${Math.round(height * 0.12)}:force_original_aspect_ratio=decrease[l]`);
      chain.push(`[${last}][l]overlay=W-w-${m}:${m}[o]`);
      last = "o";
    }
    await runFfmpeg(["-y", ...inputs, "-filter_complex", chain.join(";"), "-map", `[${last}]`, "-frames:v", "1", "out.png"], dir);
    return readFileSync(join(dir, "out.png"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
