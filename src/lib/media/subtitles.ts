import { z } from "zod";

export const RenderSettingsSchema = z.object({
  subtitles: z.boolean().default(true),
  fontSize: z.enum(["nho", "vua", "lon"]).default("vua"),
  position: z.enum(["duoi", "giua"]).default("duoi"),
  musicAssetId: z.string().optional(),
  musicVolume: z.number().min(0).max(1).default(0.15),
  speed: z.union([z.literal(1), z.literal(1.1), z.literal(1.25)]).default(1),
});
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

export function buildAss(scenes: { dialogue: string; durationSec: number }[], settings: RenderSettings): string {
  const alignment = settings.position === "duoi" ? 2 : 5;
  const marginV = settings.position === "duoi" ? 300 : 0;
  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${SUBTITLE_FONT},${FONT_PX[settings.fontSize]},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,5,1,${alignment},80,80,${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const events: string[] = [];
  let offset = 0;
  for (const scene of scenes) {
    const lines = splitLines(scene.dialogue);
    const total = lines.reduce((n, l) => n + l.length, 0);
    let t = offset;
    for (const line of lines) {
      const len = (scene.durationSec * line.length) / total;
      events.push(`Dialogue: 0,${assTime(t / settings.speed)},${assTime((t + len) / settings.speed)},Default,,0,0,0,,${escapeAss(line)}`);
      t += len;
    }
    offset += scene.durationSec;
  }
  return [...header, ...events].join("\n") + "\n";
}
