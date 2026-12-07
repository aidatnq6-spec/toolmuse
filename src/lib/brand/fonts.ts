import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as opentype from "opentype.js";
import { UserError } from "@/lib/google/errors";

export const FONTS_DIR = resolve(process.cwd(), "assets/fonts");

export type BundledFont = { id: string; family: string; regular: string; bold: string };

const font = (id: string, family: string, file: string): BundledFont => ({
  id,
  family,
  regular: `${file}-Regular.ttf`,
  bold: `${file}-Bold.ttf`,
});

export const BUNDLED_FONTS: BundledFont[] = [
  font("be-vietnam-pro", "Be Vietnam Pro", "BeVietnamPro"),
  font("montserrat", "Montserrat", "Montserrat"),
  font("lexend", "Lexend", "Lexend"),
  font("nunito", "Nunito", "Nunito"),
  font("roboto-slab", "Roboto Slab", "RobotoSlab"),
  font("playfair-display", "Playfair Display", "PlayfairDisplay"),
  font("oswald", "Oswald", "Oswald"),
  font("quicksand", "Quicksand", "Quicksand"),
];

export function bundledFont(id: string): BundledFont | undefined {
  return BUNDLED_FONTS.find((f) => f.id === id);
}

function buildLetters(): string {
  const base = "abcdefghijklmnopqrstuvwxyzđ" + "ăâêôơư";
  const tones = ["̀", "̉", "̃", "́", "̣"]; // huyền hỏi ngã sắc nặng
  const vowels = ["a", "ă", "â", "e", "ê", "i", "o", "ô", "ơ", "u", "ư", "y"];
  const lower = [...base, ...vowels.flatMap((v) => tones.map((t) => (v + t).normalize("NFC")))];
  const upper = lower.map((c) => c.toUpperCase());
  return [...lower, ...upper].join("");
}

/** All 186 letters a Vietnamese font must cover: a–z, đ, ă â ê ô ơ ư and every toned vowel, lower and upper case. */
export const VIETNAMESE_LETTERS = buildLetters();

const NOT_A_FONT = "Không đọc được file font";

function parse(buf: Buffer): opentype.Font {
  try {
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    return opentype.parse(ab);
  } catch (e) {
    throw new UserError(NOT_A_FONT, e);
  }
}

export function inspectFont(buf: Buffer): { family: string; missing: string[] } {
  const f = parse(buf);
  const names = f.names as unknown as Record<string, Record<string, Record<string, string> | undefined> | undefined>;
  // opentype.js 2.x groups the name table by platform ("windows", "macintosh"); 1.x kept it flat.
  const tables = [names.windows, names.macintosh, names as unknown as Record<string, Record<string, string> | undefined>];
  // libass matches name ID 1 (fontFamily) or the full name, never ID 16 (preferredFamily), so ID 1 wins.
  let family = "";
  for (const key of ["fontFamily", "preferredFamily"] as const) {
    for (const t of tables) {
      family = t?.[key]?.en ?? "";
      if (family) break;
    }
    if (family) break;
  }
  const missing = [...VIETNAMESE_LETTERS].filter((c) => f.charToGlyphIndex(c) === 0);
  return { family, missing };
}

export const TEXT_CACHE_MAX = 32;
// Bounded LRU: branded images copy their fonts into a fresh temp dir each time, so a path-keyed cache must not grow forever.
const cache = new Map<string, opentype.Font>();

/** Number of parsed fonts currently cached (for tests). */
export function textCacheSize(): number {
  return cache.size;
}

/** Width in pixels of `text` set in the font file at `fontFile` (absolute path) at `size` px, advance widths only. */
export function textWidth(fontFile: string, text: string, size: number): number {
  let f = cache.get(fontFile);
  if (f) {
    cache.delete(fontFile);
  } else {
    f = parse(readFileSync(fontFile));
    if (cache.size >= TEXT_CACHE_MAX) cache.delete(cache.keys().next().value as string);
  }
  cache.set(fontFile, f);
  return f.getAdvanceWidth(text, size);
}
