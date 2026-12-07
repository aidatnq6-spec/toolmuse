import { describe, it, expect, beforeAll } from "vitest";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeSheet, sheetLayout } from "@/lib/media/sheet";
import { probe, runFfmpeg } from "@/lib/media/ffmpeg";

const dir = mkdtempSync(join(tmpdir(), "muse-sheet-"));
const clip = (name: string, size: string, seconds: number) =>
  runFfmpeg(["-y", "-f", "lavfi", "-i", `testsrc=size=${size}:rate=10:duration=${seconds}`, "-pix_fmt", "yuv420p", join(dir, name)]).then(() => join(dir, name));

describe("sheetLayout", () => {
  it("portrait is 5 columns x 4 rows with 20 mid-slice times", () => {
    const l = sheetLayout(1080, 1920, 20);
    expect(l).toMatchObject({ cols: 5, rows: 4 });
    expect(l.times).toHaveLength(20);
    expect(l.times[0]).toBeCloseTo(0.5);
    expect(l.times[19]).toBeCloseTo(19.5);
  });
  it("landscape is 4 columns x 5 rows", () => {
    expect(sheetLayout(1920, 1080, 20)).toMatchObject({ cols: 4, rows: 5 });
  });
  it("square counts as landscape", () => {
    expect(sheetLayout(1000, 1000, 10)).toMatchObject({ cols: 4, rows: 5 });
  });
});

describe("makeSheet", () => {
  let portrait: string;
  beforeAll(async () => {
    portrait = await clip("p.mp4", "1080x1920", 6);
  }, 60_000);

  it("writes one JPEG of 5x4 tiles of 216x384", async () => {
    const out = join(dir, "p.jpg");
    const layout = await makeSheet(portrait, out);
    expect(layout).toMatchObject({ cols: 5, rows: 4 });
    expect(layout.times).toHaveLength(20);
    expect(layout.times[19]).toBeLessThan(6);
    expect(existsSync(out)).toBe(true);
    expect(await probe(out)).toMatchObject({ width: 5 * 216, height: 4 * 384 });
  }, 60_000);

  it("landscape makes 4x5 tiles of 384x216", async () => {
    const out = join(dir, "l.jpg");
    await makeSheet(await clip("l.mp4", "1280x720", 4), out);
    expect(await probe(out)).toMatchObject({ width: 4 * 384, height: 5 * 216 });
  }, 60_000);

  it("uses the video stream's length when the audio is longer", async () => {
    const f = join(dir, "av.mp4");
    await runFfmpeg([
      "-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=10:duration=4", "-f", "lavfi", "-i", "sine=frequency=440:duration=4.6",
      "-pix_fmt", "yuv420p", "-c:v", "libx264", "-c:a", "aac", f,
    ]);
    const out = join(dir, "av.jpg");
    const layout = await makeSheet(f, out);
    expect(layout.times[19]).toBeLessThan(4);
    expect(existsSync(out)).toBe(true);
  }, 60_000);

  it("throws when ffmpeg writes no picture", async () => {
    const out = join(dir, "nowhere", "x.jpg");
    await expect(makeSheet(portrait, out)).rejects.toThrow();
  }, 60_000);

  it("rejects a video shorter than 2 seconds", async () => {
    await expect(makeSheet(await clip("short.mp4", "1080x1920", 1), join(dir, "s.jpg"))).rejects.toThrow();
  }, 60_000);

  it("rejects a file ffprobe cannot read", async () => {
    await expect(makeSheet(join(dir, "missing.mp4"), join(dir, "m.jpg"))).rejects.toThrow();
  });
});
