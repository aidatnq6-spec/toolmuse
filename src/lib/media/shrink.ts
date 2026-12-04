import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UserError } from "@/lib/google/errors";
import { runFfmpeg } from "@/lib/media/ffmpeg";

/** First 3 minutes at ≤ 480 px wide: enough to study a video's structure, small enough to send inline and cheap. */
export async function shrinkForAnalysis(video: Buffer): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "muse-ref-"));
  try {
    await writeFile(join(dir, "in.mp4"), video);
    await runFfmpeg(
      ["-y", "-i", "in.mp4", "-t", "180", "-vf", "scale='min(480,iw)':-2,fps=10", "-c:v", "libx264", "-preset", "veryfast", "-crf", "32", "-maxrate", "400k", "-bufsize", "800k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "1", "-b:a", "48k", "out.mp4"],
      dir,
    );
    return await readFile(join(dir, "out.mp4"));
  } catch (err) {
    throw new UserError("Không đọc được file video mẫu, hãy thử file MP4 khác", err);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
