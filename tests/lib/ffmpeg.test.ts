import { describe, it, expect, beforeAll } from "vitest";
import { mkdtempSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFfmpeg, probe, mergeScenes, renderSubtitleFrame, videoFilterChain } from "@/lib/media/ffmpeg";
import { buildAss, RenderSettingsSchema } from "@/lib/media/subtitles";

const dir = mkdtempSync(join(tmpdir(), "muse-ff-"));
const p = (f: string) => join(dir, f);
const settings = RenderSettingsSchema.parse({ subtitles: true, fontSize: "vua", position: "duoi", musicVolume: 0.15, speed: 1 });

beforeAll(async () => {
  // Two 2-second clips: one 720x1280 with a tone, one 1280x720 without audio (as Veo might return).
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=24:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-shortest", "-pix_fmt", "yuv420p", p("a.mp4")]);
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=2", "-pix_fmt", "yuv420p", p("b.mp4")]);
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=3", p("music.mp3")]);
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "sine=frequency=330:duration=1.5", p("voice.wav")]);
}, 60_000);

describe("probe", () => {
  it("reads duration and whether there is audio", async () => {
    expect(await probe(p("a.mp4"))).toMatchObject({ hasAudio: true });
    const b = await probe(p("b.mp4"));
    expect(b.hasAudio).toBe(false);
    expect(b.duration).toBeCloseTo(2, 1);
  });
});

describe("mergeScenes", () => {
  it("normalises to 1080x1920, concatenates, burns subtitles and mixes music", async () => {
    writeFileSync(p("subs.ass"), buildAss([{ dialogue: "Đẹp quá trời luôn á", durationSec: 2 }, { dialogue: "Mua liền nha", durationSec: 2 }], settings));
    await mergeScenes({ clips: [p("a.mp4"), p("b.mp4")], assPath: p("subs.ass"), musicPath: p("music.mp3"), settings, out: p("out.mp4") });
    expect(existsSync(p("out.mp4"))).toBe(true);
    const info = await probe(p("out.mp4"));
    expect(info.duration).toBeGreaterThan(3.8);
    expect(info.duration).toBeLessThan(4.2);
    expect(info).toMatchObject({ width: 1080, height: 1920, hasAudio: true, audioStreams: 1 });
  }, 120_000);

  it("uses voice-over audio in place of a clip's own audio and applies speed", async () => {
    await mergeScenes({ clips: [p("a.mp4"), p("b.mp4")], audio: [p("voice.wav"), null], settings: { ...settings, speed: 1.25 }, out: p("fast.mp4") });
    const info = await probe(p("fast.mp4"));
    expect(info.duration).toBeGreaterThan(3.0);
    expect(info.duration).toBeLessThan(3.4);
  }, 120_000);
});

describe("videoFilterChain", () => {
  it("speeds up the timeline before burning subtitles (ASS times are already divided by speed)", () => {
    expect(videoFilterChain({ ...settings, speed: 1.25 }, true)).toBe("setpts=PTS/1.25,ass=subs.ass:fontsdir=fonts");
    expect(videoFilterChain(settings, false)).toBe("null");
  });
});

describe("Vietnamese subtitle glyphs", () => {
  it("renders the line with Be Vietnam Pro and no missing glyphs", async () => {
    writeFileSync(p("vi.ass"), buildAss([{ dialogue: "Đẹp quá trời luôn á, ưng dữ! Ơi, đường phố", durationSec: 2 }], settings));
    const log = await renderSubtitleFrame(p("vi.ass"), p("frame.png"));
    expect(existsSync(p("frame.png"))).toBe(true);
    expect(log).toMatch(/Be Vietnam Pro/);
    expect(log).not.toMatch(/Glyph 0x[0-9A-Fa-f]+ not found|failed to find any fallback/);
  }, 60_000);
});
