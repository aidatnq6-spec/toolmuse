import { spawn } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { RenderSettings } from "@/lib/media/subtitles";

const FFMPEG = process.env.FFMPEG_PATH ?? "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH ?? "ffprobe";
const FONTS_DIR = resolve(process.cwd(), "assets/fonts");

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

export type ProbeInfo = { duration: number; hasAudio: boolean; audioStreams: number; width?: number; height?: number };

export async function probe(path: string): Promise<ProbeInfo> {
  const { stdout } = await run(FFPROBE, ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", path]);
  const data = JSON.parse(stdout) as { streams: { codec_type: string; width?: number; height?: number }[]; format: { duration?: string } };
  const video = data.streams.find((s) => s.codec_type === "video");
  const audioStreams = data.streams.filter((s) => s.codec_type === "audio").length;
  return { duration: Number(data.format.duration ?? 0), hasAudio: audioStreams > 0, audioStreams, width: video?.width, height: video?.height };
}

/** Work dir holding subs.ass and fonts/, so filter arguments never contain Windows drive paths. */
function workDir(assPath?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "muse-render-"));
  cpSync(FONTS_DIR, join(dir, "fonts"), { recursive: true });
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
  assPath?: string;
  musicPath?: string;
  settings: RenderSettings;
  out: string;
};

export async function mergeScenes(input: MergeInput): Promise<void> {
  const { clips, audio = [], assPath, musicPath, settings, out } = input;
  const infos = await Promise.all(clips.map(probe));
  const args: string[] = ["-y"];
  for (const c of clips) args.push("-i", c);
  const voiceIndex = new Map<number, number>();
  audio.forEach((a, i) => {
    if (a) {
      voiceIndex.set(i, clips.length + voiceIndex.size);
      args.push("-i", a);
    }
  });
  const musicIndex = musicPath ? clips.length + voiceIndex.size : -1;
  if (musicPath) args.push("-stream_loop", "-1", "-i", musicPath);

  const AFMT = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
  const parts: string[] = [];
  const concatInputs: string[] = [];
  infos.forEach((info, i) => {
    const d = info.duration.toFixed(3);
    parts.push(
      `[${i}:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30,format=yuv420p,trim=duration=${d},setpts=PTS-STARTPTS[v${i}]`,
    );
    const src = voiceIndex.has(i) ? `[${voiceIndex.get(i)}:a]` : info.hasAudio ? `[${i}:a]` : null;
    parts.push(
      src
        ? `${src}${AFMT},apad,atrim=duration=${d},asetpts=PTS-STARTPTS[a${i}]`
        : `anullsrc=r=48000:cl=stereo,atrim=duration=${d},aformat=sample_fmts=fltp[a${i}]`,
    );
    concatInputs.push(`[v${i}][a${i}]`);
  });
  parts.push(`${concatInputs.join("")}concat=n=${clips.length}:v=1:a=1[vc][ac]`);

  parts.push(`[vc]${videoFilterChain(settings, !!assPath)}[vout]`);

  const aSpeed = settings.speed !== 1 ? `atempo=${settings.speed}` : "anull";
  if (musicPath) {
    parts.push(`[ac]${aSpeed}[voice]`);
    parts.push(`[${musicIndex}:a]${AFMT},volume=${settings.musicVolume}[mus]`);
    parts.push(`[voice][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`);
  } else parts.push(`[ac]${aSpeed}[aout]`);

  args.push(
    "-filter_complex", parts.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
    resolve(out),
  );

  const dir = workDir(assPath);
  try {
    await runFfmpeg(args, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
