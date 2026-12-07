import { spawn } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Aspect, RenderSettings } from "@/lib/media/subtitles";
import { FONTS_DIR } from "@/lib/brand/fonts";
import type { BrandLook } from "@/lib/brand/look";
import { hexToFfmpeg } from "@/lib/brand/kits";
import { CTA_SECONDS } from "@/lib/media/constants";
import { SFX_DIR, SOUNDS, type SfxEvent } from "@/lib/media/sfx";

export { CTA_SECONDS };

const FFMPEG = process.env.FFMPEG_PATH ?? "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH ?? "ffprobe";

function run(bin: string, args: string[], cwd?: string): Promise<{ stdout: string; stderr: string }> {
  return new Promise((ok, fail) => {
    const child = spawn(bin, args, { cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", fail);
    child.on("close", (code) =>
      code === 0 ? ok({ stdout, stderr }) : fail(new Error(`${bin} exited ${code}: ${stderr.slice(-2000)}`)),
    );
  });
}

/** Runs ffmpeg; rejects with the tail of stderr. Resolves with stderr (useful for logs). */
export const runFfmpeg = async (args: string[], cwd?: string): Promise<string> =>
  (await run(FFMPEG, ["-hide_banner", ...args], cwd)).stderr;

const soundUsable = new Map<string, Promise<boolean>>();

/** True when the file exists and ffprobe can read an audio stream from it; the answer is cached per path. */
function isUsableSound(file: string): Promise<boolean> {
  let known = soundUsable.get(file);
  if (!known) {
    known = existsSync(file) ? probe(file).then((i) => i.hasAudio, () => false) : Promise.resolve(false);
    soundUsable.set(file, known);
  }
  return known;
}

/** `duration` is the container's; `videoDuration` is the first video stream's (absent when the container does not say). */
export type ProbeInfo = { duration: number; videoDuration?: number; hasAudio: boolean; audioStreams: number; width?: number; height?: number };

export async function probe(path: string): Promise<ProbeInfo> {
  const { stdout } = await run(FFPROBE, ["-v", "error", "-show_entries", "stream=codec_type,width,height,duration:format=duration", "-of", "json", path]);
  const data = JSON.parse(stdout) as { streams: { codec_type: string; width?: number; height?: number; duration?: string }[]; format: { duration?: string } };
  const video = data.streams.find((s) => s.codec_type === "video");
  const audioStreams = data.streams.filter((s) => s.codec_type === "audio").length;
  const vd = Number(video?.duration);
  return { duration: Number(data.format.duration ?? 0), videoDuration: vd > 0 ? vd : undefined, hasAudio: audioStreams > 0, audioStreams, width: video?.width, height: video?.height };
}

/** Work dir holding subs.ass and fonts/, so filter arguments never contain Windows drive paths. */
function workDir(assPath?: string, fontsFrom?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "muse-render-"));
  cpSync(FONTS_DIR, join(dir, "fonts"), { recursive: true });
  if (fontsFrom && existsSync(fontsFrom)) cpSync(fontsFrom, join(dir, "fonts"), { recursive: true });
  if (assPath) copyFileSync(assPath, join(dir, "subs.ass"));
  return dir;
}

/** Post-concat video filters. Speed-up comes first because buildAss already divides subtitle times by speed. */
export function videoFilterChain(settings: Pick<RenderSettings, "speed">, hasAss: boolean): string {
  const chain = [settings.speed !== 1 ? `setpts=PTS/${settings.speed}` : null, hasAss ? "ass=subs.ass:fontsdir=fonts" : null].filter(Boolean);
  return chain.length ? chain.join(",") : "null";
}

export type MergeInput = {
  clips: string[];
  /** Per-clip voice-over replacing the clip's own audio (TTS mode); null keeps the clip audio. */
  audio?: (string | null)[];
  /** Per-clip [start, end] in seconds kept after "Tự cắt khoảng lặng"; null keeps the whole clip. */
  trim?: (SpeechBounds | null)[];
  /** Per-clip "Tắt tiếng khi ghép". */
  mute?: boolean[];
  assPath?: string;
  /** Brand kit colours and fonts for the CTA card (the subtitles get theirs through buildAss). */
  look?: BrandLook | null;
  /** Dir holding the kit's font files (what loadBrandLook filled); copied into the work dir's fonts/. */
  fontsFrom?: string;
  musicPath?: string;
  logoPath?: string;
  /** "Cảnh kết kêu gọi mua": 2.5 s card made from this image with the text centred. */
  cta?: { imagePath: string; text: string };
  /** Sound effects placed on the final timeline (planSfx); sounds whose file is missing or unreadable are skipped. */
  sfx?: SfxEvent[];
  /** Where the sound files live (default SFX_DIR); tests point it elsewhere. */
  sfxDir?: string;
  aspect?: Aspect;
  settings: RenderSettings;
  out: string;
  /** 0–100 while encoding. */
  onProgress?: (pct: number) => void;
};

/** ffmpeg xfade type per "Chuyển cảnh" option; "cat" never reaches xfade (it uses concat). */
/**
 * Holds the last frame so a clip's video lasts exactly `d` (its container length may come from longer audio):
 * xfade drops everything after an input that ends before the transition offset.
 */
const pad = (d: string) => `tpad=stop_mode=clone:stop_duration=${d},trim=duration=${d},`;

const XFADE: Record<RenderSettings["transition"], string> = { cat: "fade", hoa_mo: "fade", luot: "slideleft", chop: "fadewhite" };

/** Overlap between scenes for a transition: 0 for a hard cut or one scene; never more than a third of the shortest scene. */
export function transitionSeconds(transition: RenderSettings["transition"], durations: number[]): number {
  if (transition === "cat" || durations.length < 2) return 0;
  const base = transition === "chop" ? 0.3 : 0.4;
  return Math.min(base, Math.min(...durations) / 3);
}

/** Start of each scene on the merged timeline (before speed-up) when neighbours overlap by `t` seconds. */
export function sceneStarts(durations: number[], t: number): number[] {
  const starts: number[] = [];
  let at = 0;
  for (const d of durations) {
    starts.push(at);
    at += d - t;
  }
  return starts;
}

export const LOUDNORM = "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000";

/** Integrated loudness (LUFS) of a file's audio, measured with ebur128. */
export async function measureLoudness(path: string): Promise<number> {
  const log = await runFfmpeg(["-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"]);
  const all = [...log.matchAll(/I:\s+(-?[\d.]+) LUFS/g)];
  if (!all.length) throw new Error("ebur128 printed no integrated loudness");
  return Number(all[all.length - 1][1]);
}
const SIZE = { "9:16": [1080, 1920], "16:9": [1920, 1080] } as const;

/** Shop logo width: at most 18% of the video width, height keeps the aspect. */
export const logoFilter = (videoWidth: number, videoHeight: number) =>
  `scale=w=${Math.round(videoWidth * 0.18)}:h=${Math.round(videoHeight * 0.12)}:force_original_aspect_ratio=decrease`;

/**
 * CTA text layout: one line, or two lines split at the space nearest the middle, with the font shrunk
 * so the longest line fits 90% of the width (Be Vietnam Pro Bold is about 0.6 em per character).
 */
export function ctaLayout(text: string, W: number, H: number): { lines: string[]; fontSize: number } {
  const base = Math.round(H / (H > W ? 22 : 13));
  const clean = text.replace(/\s+/g, " ").trim();
  let lines = [clean];
  if (clean.length > 22) {
    const mid = clean.length / 2;
    const spaces = [...clean.matchAll(/ /g)].map((m) => m.index!);
    const cut = spaces.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
    if (cut !== undefined) lines = [clean.slice(0, cut), clean.slice(cut + 1)];
  }
  const longest = Math.max(...lines.map((l) => l.length));
  return { lines, fontSize: Math.min(base, Math.floor((W * 0.9) / (longest * 0.6))) };
}

/** The CTA card filter chain for input `index`. Without a look it is the original black-dim + white text card. */
export function ctaCardFilter(index: number, W: number, H: number, text: string, look: BrandLook | null): string {
  const { lines, fontSize } = ctaLayout(text, W, H);
  const spacing = Math.round(fontSize * 0.25);
  const base = `[${index}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=30,`;
  const tail = `format=yuv420p,trim=duration=${CTA_SECONDS},setpts=PTS-STARTPTS[cv]`;
  const draw = (file: string, colour: string) =>
    `drawtext=fontfile=fonts/${file}:textfile=cta.txt:expansion=none:text_align=C:line_spacing=${spacing}:fontcolor=${colour}:fontsize=${fontSize}:borderw=5:bordercolor=black:x=(w-text_w)/2:y=(h-text_h)/2,`;
  if (!look) return `${base}drawbox=x=0:y=0:w=iw:h=ih:color=black@0.4:t=fill,${draw("BeVietnamPro-Bold.ttf", "white")}${tail}`;
  // Band behind the text: the text block plus 0.6 font size above and below.
  const block = lines.length * fontSize + (lines.length - 1) * spacing;
  const band = Math.round(block + 2 * 0.6 * fontSize);
  return `${base}drawbox=x=0:y=(ih-${band})/2:w=iw:h=${band}:color=${hexToFfmpeg(look.primary)}@0.85:t=fill,${draw(look.heading.drawFile, hexToFfmpeg(look.text))}${tail}`;
}

export async function mergeScenes(input: MergeInput): Promise<void> {
  const { clips, audio = [], trim = [], mute = [], assPath, look = null, fontsFrom, musicPath, logoPath, cta, aspect = "9:16", settings, out, onProgress } = input;
  const [W, H] = SIZE[aspect];
  const infos = await Promise.all(clips.map(probe));
  const args: string[] = ["-y", "-nostats", "-progress", "pipe:1"];
  // ffmpeg runs inside a temp work dir, so every input path must be absolute.
  for (const c of clips) args.push("-i", resolve(c));
  let next = clips.length;
  const voiceIndex = new Map<number, number>();
  audio.forEach((a, i) => {
    if (a) {
      voiceIndex.set(i, next++);
      args.push("-i", resolve(a));
    }
  });
  const musicIndex = musicPath ? next++ : -1;
  if (musicPath) args.push("-stream_loop", "-1", "-i", resolve(musicPath));
  const logoIndex = logoPath ? next++ : -1;
  if (logoPath) args.push("-i", resolve(logoPath));
  const ctaIndex = cta ? next++ : -1;
  if (cta) args.push("-loop", "1", "-t", String(CTA_SECONDS), "-i", resolve(cta.imagePath));
  // One input per distinct sound file that exists on disk; a missing one is skipped (the render never fails for it).
  const sfxInputs = new Map<string, { index: number; events: SfxEvent[] }>();
  const sfxMissing = new Set<string>();
  const sfxDir = input.sfxDir ?? SFX_DIR;
  for (const ev of input.sfx ?? []) {
    const known = sfxInputs.get(ev.sound);
    if (known) known.events.push(ev);
    else if (!sfxMissing.has(ev.sound)) {
      const file = SOUNDS[ev.sound] ? resolve(sfxDir, SOUNDS[ev.sound].file) : null;
      if (file && (await isUsableSound(file))) {
        sfxInputs.set(ev.sound, { index: next++, events: [ev] });
        args.push("-i", file);
      } else {
        sfxMissing.add(ev.sound);
        console.warn(`[sfx] sound file missing or unreadable for "${ev.sound}", skipped`);
      }
    }
  }

  const AFMT = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
  const silence = (d: string, label: string) => `anullsrc=r=48000:cl=stereo,atrim=duration=${d},aformat=sample_fmts=fltp[${label}]`;
  const parts: string[] = [];
  const concatInputs: string[] = [];
  let sceneSeconds = 0;
  const durations = infos.map((info, i) => Math.max(0.1, (trim[i]?.end ?? info.duration) - (trim[i]?.start ?? 0)));
  const t = transitionSeconds(settings.transition, durations);
  infos.forEach((info, i) => {
    const s0 = trim[i]?.start ?? 0;
    const s1 = trim[i]?.end ?? info.duration;
    const d = Math.max(0.1, s1 - s0).toFixed(3);
    sceneSeconds += Number(d);
    parts.push(
      `[${i}:v]trim=start=${s0.toFixed(3)}:end=${s1.toFixed(3)},setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30,${t ? pad(d) : ""}format=yuv420p[v${i}]`,
    );
    if (mute[i]) parts.push(silence(d, `a${i}`));
    else if (voiceIndex.has(i)) parts.push(`[${voiceIndex.get(i)}:a]${AFMT},apad,atrim=duration=${d},asetpts=PTS-STARTPTS[a${i}]`);
    else if (info.hasAudio)
      parts.push(`[${i}:a]atrim=start=${s0.toFixed(3)}:end=${s1.toFixed(3)},asetpts=PTS-STARTPTS,${AFMT},apad,atrim=duration=${d}[a${i}]`);
    else parts.push(silence(d, `a${i}`));
    concatInputs.push(`[v${i}][a${i}]`);
  });
  if (t === 0) parts.push(`${concatInputs.join("")}concat=n=${clips.length}:v=1:a=1[vc][ac]`);
  else {
    const starts = sceneStarts(durations, t);
    let pv = "[v0]";
    let pa = "[a0]";
    for (let i = 1; i < clips.length; i++) {
      const last = i === clips.length - 1;
      const nv = last ? "[vc]" : `[xv${i}]`;
      const na = last ? "[ac]" : `[xa${i}]`;
      parts.push(`${pv}[v${i}]xfade=transition=${XFADE[settings.transition]}:duration=${t.toFixed(3)}:offset=${starts[i].toFixed(3)}${nv}`);
      parts.push(`${pa}[a${i}]acrossfade=d=${t.toFixed(3)}${na}`);
      pv = nv;
      pa = na;
    }
    sceneSeconds -= (clips.length - 1) * t;
  }
  parts.push(`[vc]${videoFilterChain(settings, !!assPath)}[vs]`);
  parts.push(`[ac]${settings.speed !== 1 ? `atempo=${settings.speed}` : "anull"}[as]`);

  // The CTA card is appended after the speed-up so it always lasts 2.5 s.
  let v = "[vs]";
  let a = "[as]";
  if (cta) {
    parts.push(ctaCardFilter(ctaIndex, W, H, cta.text, look));
    parts.push(silence(String(CTA_SECONDS), "ca"));
    parts.push(`[vs][as][cv][ca]concat=n=2:v=1:a=1[vj][aj]`);
    v = "[vj]";
    a = "[aj]";
  }
  if (logoPath) {
    parts.push(`[${logoIndex}:v]${logoFilter(W, H)},format=rgba[lg]`);
    parts.push(`${v}[lg]overlay=main_w-overlay_w-40:40:format=auto[vl]`);
    v = "[vl]";
  }
  parts.push(`${v}format=yuv420p[vout]`);
  if (sfxInputs.size) {
    // Each event is delayed to its moment and set in level; the main audio defines the length (duration=first).
    const labels: string[] = [];
    for (const { index, events } of sfxInputs.values()) {
      const src = events.length > 1 ? events.map((_, k) => `[sx${index}_${k}]`) : [`[${index}:a]`];
      if (events.length > 1) parts.push(`[${index}:a]asplit=${events.length}${src.join("")}`);
      events.forEach((ev, k) => {
        const ms = Math.round(ev.at * 1000);
        parts.push(`${src[k]}${AFMT},adelay=${ms}|${ms},volume=${ev.gainDb}dB[sf${index}_${k}]`);
        labels.push(`[sf${index}_${k}]`);
      });
    }
    parts.push(`${a}${labels.join("")}amix=inputs=${labels.length + 1}:duration=first:dropout_transition=0:normalize=0[asfx]`);
    a = "[asfx]";
  }
  if (musicPath) {
    parts.push(`[${musicIndex}:a]${AFMT},volume=${settings.musicVolume}[mus]`);
    parts.push(`${a}[mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[amix]`);
  } else parts.push(`${a}anull[amix]`);
  // Even loudness on every platform; loudnorm works at 192 kHz internally, so resample back.
  parts.push(`[amix]${LOUDNORM}[aout]`);

  args.push(
    "-filter_complex", parts.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
    resolve(out),
  );

  const totalSec = sceneSeconds / settings.speed + (cta ? CTA_SECONDS : 0);
  const dir = workDir(assPath, fontsFrom);
  if (cta) writeFileSync(join(dir, "cta.txt"), ctaLayout(cta.text, W, H).lines.join("\n"), "utf8");
  try {
    await runWithProgress(["-hide_banner", ...args], dir, (sec) => onProgress?.(Math.min(99, Math.round((sec / totalSec) * 100))));
    onProgress?.(100);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Runs ffmpeg with "-progress pipe:1" and reports the encoded position in seconds. */
function runWithProgress(args: string[], cwd: string, onSeconds: (sec: number) => void): Promise<void> {
  return new Promise((ok, fail) => {
    const child = spawn(FFMPEG, args, { cwd, windowsHide: true });
    let stderr = "";
    let buf = "";
    child.stdout.on("data", (d) => {
      buf += d;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const m = line.match(/^out_time_(?:us|ms)=(\d+)/);
        if (m) onSeconds(Number(m[1]) / 1_000_000);
      }
    });
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));
    child.on("error", fail);
    child.on("close", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg exited ${code}: ${stderr.slice(-2000)}`))));
  });
}

export type SpeechBounds = { start: number; end: number };

/**
 * Where speech starts and ends in a clip (for "Tự cắt khoảng lặng"), using silencedetect at -35 dB / 0.3 s.
 * A clip with no audio, or with no sound at all, is kept whole.
 */
export async function detectSpeechBounds(clip: string): Promise<SpeechBounds> {
  const info = await probe(clip);
  const whole = { start: 0, end: info.duration };
  if (!info.hasAudio) return whole;
  const log = await runFfmpeg(["-i", clip, "-af", "silencedetect=noise=-35dB:d=0.3", "-f", "null", "-"]);
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const PAD = 0.05;
  let start = 0;
  let end = info.duration;
  if (starts.length && starts[0] < 0.05) start = Math.max(0, (ends[0] ?? info.duration) - PAD);
  const lastStart = starts[starts.length - 1];
  const lastEnd = ends.length === starts.length ? ends[ends.length - 1] : undefined;
  if (lastStart !== undefined && (lastEnd === undefined || lastEnd >= info.duration - 0.05) && lastStart > start)
    end = Math.min(info.duration, lastStart + PAD);
  return end - start < 0.3 ? whole : { start, end };
}

/** Renders the first frame of an ASS file on black; returns ffmpeg's verbose log (font selection, glyph warnings). */
export async function renderSubtitleFrame(assPath: string, outPng: string): Promise<string> {
  const dir = workDir(assPath);
  try {
    return await runFfmpeg(
      ["-y", "-loglevel", "verbose", "-f", "lavfi", "-i", "color=black:s=1080x1920:d=1", "-vf", "ass=subs.ass:fontsdir=fonts", "-frames:v", "1", resolve(outPng)],
      dir,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
