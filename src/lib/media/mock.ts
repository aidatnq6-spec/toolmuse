import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { runFfmpeg } from "@/lib/media/ffmpeg";
import { IMAGE_SIZE, type ImageAspect } from "@/lib/images/purposes";

/**
 * Test mode (MEDIA_MODE=mock): a scene "image" is one of the uploaded photos cropped to 9:16,
 * alternating character and product photos by scene index. No Google call, no cost.
 */
export type Aspect = "9:16" | "16:9";
const SIZE = { "9:16": [1080, 1920], "16:9": [1920, 1080] } as const;
const PLAIN = ["#8fb8de", "#f2c6a0", "#a8d5ba", "#d9b8e8", "#f5e1a4"];

export async function mockSceneImage(refs: { character: Buffer[]; product: Buffer[] }, sceneIndex: number, aspect: Aspect = "9:16"): Promise<Buffer> {
  const pool = [...refs.character, ...refs.product];
  // Idea projects may have no photos at all: a plain frame (no text) stands in for the scene image.
  if (!pool.length) {
    const [width, height] = SIZE[aspect];
    return sharp({ create: { width, height, channels: 3, background: PLAIN[sceneIndex % PLAIN.length] } }).png().toBuffer();
  }
  const source = pool[sceneIndex % pool.length];
  return sharp(source).rotate().resize(SIZE[aspect][0], SIZE[aspect][1], { fit: "cover", position: "attention" }).png().toBuffer();
}

/** Test mode for "Tạo Ảnh": one of the reference photos cover-cropped to the image size, or a plain frame. */
export async function mockStillImage(refs: Buffer[], index: number, aspect: ImageAspect): Promise<Buffer> {
  const [width, height] = IMAGE_SIZE[aspect];
  if (!refs.length) return sharp({ create: { width, height, channels: 3, background: PLAIN[index % PLAIN.length] } }).png().toBuffer();
  return sharp(refs[index % refs.length]).rotate().resize(width, height, { fit: "cover", position: "attention" }).png().toBuffer();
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
