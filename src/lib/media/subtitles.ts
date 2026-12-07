import { z } from "zod";
import type { BrandLook } from "@/lib/brand/look";
import { hexToAss } from "@/lib/brand/kits";

export const RenderSettingsSchema = z.object({
  subtitles: z.boolean().default(true),
  fontSize: z.enum(["nho", "vua", "lon"]).default("vua"),
  position: z.enum(["tren", "giua", "duoi"]).default("duoi"),
  /** TikTok: bold UPPERCASE with heavy outline · Cổ điển: regular with thin outline · Nền đen: text on a dark box. */
  subtitleStyle: z.enum(["tiktok", "co_dien", "nen_den"]).default("tiktok"),
  /** "Tự cắt khoảng lặng đầu/cuối mỗi cảnh" */
  trimSilence: z.boolean().default(false),
  /** "Cảnh kết kêu gọi mua (+2,5 giây)" */
  ctaEnd: z.boolean().default(false),
  ctaText: z.string().trim().min(1).max(60).default("Bấm giỏ hàng mua ngay"),
  logoAssetId: z.string().optional(),
  /** Show the brand kit's logo when the project has none of its own. */
  useBrandLogo: z.boolean().default(true),
  musicAssetId: z.string().optional(),
  musicVolume: z.number().min(0).max(1).default(0.15),
  /** 1.1 kept so renders saved before 1.15 existed still parse. */
  speed: z.union([z.literal(1), z.literal(1.1), z.literal(1.15), z.literal(1.25)]).default(1),
  /** "Từ khóa nhấn": 1–2 highlighted key phrases per scene, independent of the subtitles. */
  keytext: z.boolean().default(true),
  /** "Chuyển cảnh": Cắt thẳng · Hòa mờ · Lướt ngang · Chớp trắng. */
  transition: z.enum(["cat", "hoa_mo", "luot", "chop"]).default("cat"),
  /** Hiệu ứng âm thanh: whoosh on scene changes, pop on Keytext, shimmer on the CTA card. */
  sfx: z.boolean().default(true),
});

export type Aspect = "9:16" | "16:9";
export type RenderSettings = z.infer<typeof RenderSettingsSchema>;

export const SUBTITLE_FONT = "Be Vietnam Pro";
const FONT_PX = { nho: 52, vua: 66, lon: 82 } as const;
const MAX_LINE = 42;

/** ASS timestamp H:MM:SS.cc */
export function assTime(sec: number): string {
  const cs = Math.round(sec * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  const two = (n: number) => String(n).padStart(2, "0");
  return `${h}:${two(m)}:${two(s)}.${two(c)}`;
}

/** Sentence-first split, then greedy word wrap to ≤ 42 characters. */
export function splitLines(text: string): string[] {
  const lines: string[] = [];
  for (const sentence of text.trim().split(/(?<=[.!?…])\s+/)) {
    let line = "";
    for (const word of sentence.split(/\s+/).filter(Boolean)) {
      if (line && line.length + 1 + word.length > MAX_LINE) {
        lines.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

const escapeAss = (s: string) => s.replace(/[{}]/g, (c) => (c === "{" ? "(" : ")")).replace(/\r?\n/g, " ");

const ALIGN = { tren: 8, giua: 5, duoi: 2 } as const;
const YELLOW = String.raw`{\c&H00D7FF&}`;

/** ASS style line per subtitle style. Fields follow the V4+ Format line below. */
function styleLine(settings: RenderSettings, aspect: Aspect, look: BrandLook | null): string {
  const portrait = aspect === "9:16";
  const size = Math.round(FONT_PX[settings.fontSize] * (portrait ? 1 : 0.8));
  const marginV = settings.position === "giua" ? 0 : settings.position === "tren" ? (portrait ? 220 : 90) : portrait ? 300 : 110;
  const align = ALIGN[settings.position];
  const [bold, border, outline, shadow, outlineColour, backColour] =
    settings.subtitleStyle === "co_dien"
      ? [0, 1, 3, 1, "&H00000000", "&H64000000"]
      : settings.subtitleStyle === "nen_den"
        ? [-1, 3, 14, 0, "&H80000000", "&H80000000"]
        : [-1, 1, 6, 2, "&H00000000", "&H64000000"];
  return `Style: Default,${look?.body.family ?? SUBTITLE_FONT},${size},&H00FFFFFF,&H00FFFFFF,${outlineColour},${backColour},${bold},0,0,0,100,100,0,0,${border},${outline},${shadow},${align},80,80,${marginV},1`;
}

/** Keytext: big bold yellow phrase on the opposite side of the subtitles. */
function keytextStyleLine(settings: RenderSettings, aspect: Aspect, look: BrandLook | null): string {
  const portrait = aspect === "9:16";
  const size = Math.round(FONT_PX[settings.fontSize] * (portrait ? 1 : 0.8) * 1.6);
  const align = settings.position === "tren" ? 2 : 8;
  const marginV = portrait ? 380 : 140;
  const colour = look ? hexToAss(look.accent) : "&H0000D7FF";
  return `Style: Keytext,${look?.heading.family ?? SUBTITLE_FONT},${size},${colour},${colour},&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,6,2,${align},80,80,${marginV},1`;
}

const KEYTEXT_SECONDS = 1.2;
const KEYTEXT_MIN_SECONDS = 0.6;
/** The POP animation below reaches full size this long after a keytext appears. */
export const KEYTEXT_POP_SECONDS = 0.15;
const POP = String.raw`{\fscx80\fscy80\t(0,150,\fscx100\fscy100)\fad(0,150)}`;
const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase("vi-VN");

export type AssScene = {
  dialogue: string;
  durationSec: number;
  /** Start on the merged timeline before speed-up; defaults to the sum of the previous scenes' durations. */
  start?: number;
  /** Phrases from the dialogue to show as Keytext. */
  keytexts?: string[];
};

type Span = { start: number; sceneEnd: number };

/** Where each scene sits on the merged timeline (before speed-up); a scene ends where the next one starts. */
function sceneSpans(scenes: AssScene[]): Span[] {
  let offset = 0;
  return scenes.map((scene, i) => {
    const start = scene.start ?? offset;
    offset = start + scene.durationSec;
    return { start, sceneEnd: Math.min(start + scene.durationSec, scenes[i + 1]?.start ?? Infinity) };
  });
}

/** Keytexts that fit in a scene: start and end before speed-up, in the order they are shown. */
function placeKeytexts(scene: AssScene, { start, sceneEnd }: Span, settings: RenderSettings): { phrase: string; t0: number; t1: number }[] {
  if (!(settings.keytext && scene.keytexts?.length && scene.dialogue)) return [];
  // Spoken time is estimated from where the phrase sits in the line, like the subtitle timing.
  const folded = fold(scene.dialogue);
  let freeFrom = start;
  const out: { phrase: string; t0: number; t1: number }[] = [];
  const placed = scene.keytexts.map((phrase) => ({ phrase, index: folded.indexOf(fold(phrase)) })).filter((k) => k.index >= 0);
  for (const { phrase, index } of placed.sort((a, b) => a.index - b.index)) {
    // A phrase near the end of the line is moved earlier so it still fits in the scene.
    const t0 = Math.max(start, Math.min(start + (scene.durationSec * index) / folded.length, sceneEnd - KEYTEXT_SECONDS));
    const t1 = Math.min(t0 + KEYTEXT_SECONDS, sceneEnd);
    if (t0 < freeFrom - 0.001 || t1 - t0 < KEYTEXT_MIN_SECONDS) continue;
    out.push({ phrase, t0, t1 });
    freeFrom = t1;
  }
  return out;
}

/** Start second of every keytext buildAss shows, on the video's final (sped-up) timeline, in order. */
export function keytextTimes(scenes: AssScene[], settings: RenderSettings): number[] {
  const spans = sceneSpans(scenes);
  return scenes.flatMap((scene, i) => placeKeytexts(scene, spans[i], settings).map((k) => k.t0 / settings.speed));
}

export function buildAss(scenes: AssScene[], settings: RenderSettings, aspect: Aspect = "9:16", look: BrandLook | null = null): string {
  // Inline overrides use &HBBGGRR& (no alpha), unlike the style colours.
  const highlight = look ? String.raw`{\c&H${hexToAss(look.accent).slice(4)}&}` : YELLOW;
  const [resX, resY] = aspect === "9:16" ? [1080, 1920] : [1920, 1080];
  const tiktok = settings.subtitleStyle === "tiktok";
  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${resX}`,
    `PlayResY: ${resY}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    styleLine(settings, aspect, look),
    keytextStyleLine(settings, aspect, look),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const events: string[] = [];
  const spans = sceneSpans(scenes);
  let lineNo = 0;
  const at = (sec: number) => assTime(sec / settings.speed);
  for (const [i, scene] of scenes.entries()) {
    const { start, sceneEnd } = spans[i];
    if (settings.subtitles) {
      const lines = splitLines(scene.dialogue);
      const total = lines.reduce((n, l) => n + l.length, 0);
      let t = start;
      for (const line of lines) {
        const len = (scene.durationSec * line.length) / total;
        const text = tiktok ? escapeAss(line).toLocaleUpperCase("vi-VN") : escapeAss(line);
        const colour = tiktok && lineNo++ % 2 === 1 ? highlight : "";
        if (t < sceneEnd) events.push(`Dialogue: 0,${at(t)},${at(Math.min(t + len, sceneEnd))},Default,,0,0,0,,${colour}${text}`);
        t += len;
      }
    }
    for (const { phrase, t0, t1 } of placeKeytexts(scene, spans[i], settings))
      events.push(`Dialogue: 1,${at(t0)},${at(t1)},Keytext,,0,0,0,,${POP}${escapeAss(phrase).toLocaleUpperCase("vi-VN")}`);
  }
  return [...header, ...events].join("\n") + "\n";
}
