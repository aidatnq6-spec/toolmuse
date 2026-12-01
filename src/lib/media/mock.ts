import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { runFfmpeg } from "@/lib/media/ffmpeg";

/**
 * Test mode (MEDIA_MODE=mock): a scene "image" is one of the uploaded photos cropped to 9:16,
 * alternating character and product photos by scene index. No Google call, no cost.
 */
export type Aspect = "9:16" | "16:9";
const SIZE = { "9:16": [1080, 1920], "16:9": [1920, 1080] } as const;

export async function mockSceneImage(refs: { character: Buffer[]; product: Buffer[] }, sceneIndex: number, aspect: Aspect = "9:16"): Promise<Buffer> {
  const pool = [...refs.character, ...refs.product];
  if (!pool.length) throw new Error("no reference photos");
  const source = pool[sceneIndex % pool.length];
  return sharp(source).rotate().resize(SIZE[aspect][0], SIZE[aspect][1], { fit: "cover", position: "attention" }).png().toBuffer();
}

/** Test mode: a slow zoom-in clip of `seconds` from the scene image, with a silent audio track. */
export async function mockSceneVideo(image: Buffer, seconds: number, aspect: Aspect = "9:16"): Promise<Buffer> {
  const [w, h] = SIZE[aspect];
  const dir = mkdtempSync(join(tmpdir(), "muse-mock-"));
  try {
    writeFileSync(join(dir, "in.png"), image);
    const frames = Math.round(seconds * 30);
    await runFfmpeg(
      [
        "-y",
        "-loop", "1", "-i", "in.png",
        "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
        "-filter_complex",
        `[0:v]scale=${w * 2}:${h * 2},zoompan=z='min(1+0.0015*on,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${w}x${h}:fps=30,format=yuv420p[v]`,
        "-map", "[v]", "-map", "1:a",
        "-t", String(seconds),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        "-c:a", "aac", "-shortest",
        "out.mp4",
      ],
      dir,
    );
    return readFileSync(join(dir, "out.mp4"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
