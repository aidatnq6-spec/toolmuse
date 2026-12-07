import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { FONTS_DIR } from "@/lib/brand/fonts";
import { probe, runFfmpeg } from "@/lib/media/ffmpeg";

export const SHEET_FRAMES = 20;
/** Shortest side of one tile in pixels; the long side follows 9:16 / 16:9. */
const TILE_SHORT = 216;
const TILE_LONG = 384;
/** A video shorter than this has no meaningful 20 frames. */
export const SHEET_MIN_SECONDS = 2;

export type SheetLayout = { cols: number; rows: number; times: number[] };

/** Grid and frame times of the sheet: 20 frames at the middle of 20 equal slices; portrait 5x4, otherwise 4x5. */
export function sheetLayout(width: number, height: number, duration: number): SheetLayout {
  const portrait = height > width;
  return {
    cols: portrait ? 5 : 4,
    rows: portrait ? 4 : 5,
    times: Array.from({ length: SHEET_FRAMES }, (_, i) => (duration * (i + 0.5)) / SHEET_FRAMES),
  };
}

const mmss = (t: number) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/**
 * Writes one JPEG holding 20 frames of the video with an "mm:ss" label on each, and returns the grid.
 * Throws when ffprobe cannot read the file or it is shorter than 2 s.
 */
export async function makeSheet(videoPath: string, outPath: string): Promise<SheetLayout> {
  const info = await probe(videoPath);
  // The container may outlast the picture (a music tail); seeking past the last frame writes nothing.
  const duration = info.videoDuration ?? info.duration;
  if (!info.width || !info.height || !(duration >= SHEET_MIN_SECONDS)) {
    throw new Error(`video too short or unreadable for a contact sheet (duration ${duration})`);
  }
  const layout = sheetLayout(info.width, info.height, duration);
  const [tw, th] = info.height > info.width ? [TILE_SHORT, TILE_LONG] : [TILE_LONG, TILE_SHORT];

  const args = ["-y", "-nostats"];
  for (const t of layout.times) args.push("-ss", t.toFixed(3), "-threads", "2", "-i", resolve(videoPath));
  const tiles = layout.times.map(
    (t, i) =>
      `[${i}:v]scale=${tw}:${th}:force_original_aspect_ratio=decrease,pad=${tw}:${th}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,` +
      `drawtext=fontfile=BeVietnamPro-Bold.ttf:text='${mmss(t).replace(":", "\\:")}':fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=5:x=6:y=6[t${i}]`,
  );
  const positions = layout.times.map((_, i) => `${(i % layout.cols) * tw}_${Math.floor(i / layout.cols) * th}`);
  const graph = [...tiles, `${layout.times.map((_, i) => `[t${i}]`).join("")}xstack=inputs=${SHEET_FRAMES}:layout=${positions.join("|")},format=yuvj420p[out]`].join(";");
  args.push("-filter_complex", graph, "-map", "[out]", "-frames:v", "1", "-q:v", "4", resolve(outPath));
  // cwd holds the bundled font, so the filter needs no drive-letter path.
  await runFfmpeg(args, FONTS_DIR);
  // ffmpeg exits 0 without a picture when a seek lands past the last frame.
  if (!existsSync(outPath) || statSync(outPath).size === 0) throw new Error("ffmpeg wrote no contact sheet");
  return layout;
}
