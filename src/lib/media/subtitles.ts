import { z } from "zod";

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
  musicAssetId: z.string().optional(),
  musicVolume: z.number().min(0).max(1).default(0.15),
  /** 1.1 kept so renders saved before 1.15 existed still parse. */
  speed: z.union([z.literal(1), z.literal(1.1), z.literal(1.15), z.literal(1.25)]).default(1),
  /** "Từ khóa nhấn": 1–2 highlighted key phrases per scene, independent of the subtitles. */
  keytext: z.boolean().default(true),
  /** "Chuyển cảnh": Cắt thẳng · Hòa mờ · Lướt ngang · Chớp trắng. */
  transition: z.enum(["cat", "hoa_mo", "luot", "chop"]).default("cat"),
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
function styleLine(settings: RenderSettings, aspect: Aspect): string {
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
  return `Style: Default,${SUBTITLE_FONT},${size},&H00FFFFFF,&H00FFFFFF,${outlineColour},${backColour},${bold},0,0,0,100,100,0,0,${border},${outline},${shadow},${align},80,80,${marginV},1`;
}

export function buildAss(scenes: { dialogue: string; durationSec: number }[], settings: RenderSettings, aspect: Aspect = "9:16"): string {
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
    styleLine(settings, aspect),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const events: string[] = [];
  let offset = 0;
  let lineNo = 0;
  for (const scene of scenes) {
    const lines = splitLines(scene.dialogue);
    const total = lines.reduce((n, l) => n + l.length, 0);
    let t = offset;
    for (const line of lines) {
      const len = (scene.durationSec * line.length) / total;
      const text = tiktok ? escapeAss(line).toLocaleUpperCase("vi-VN") : escapeAss(line);
      const colour = tiktok && lineNo++ % 2 === 1 ? YELLOW : "";
      events.push(`Dialogue: 0,${assTime(t / settings.speed)},${assTime((t + len) / settings.speed)},Default,,0,0,0,,${colour}${text}`);
      t += len;
    }
    offset += scene.durationSec;
  }
  return [...header, ...events].join("\n") + "\n";
}
