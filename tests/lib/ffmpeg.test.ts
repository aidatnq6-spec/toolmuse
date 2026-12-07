import { describe, it, expect, beforeAll, vi } from "vitest";
import * as cp from "node:child_process";

// Passthrough spy so a test can read the exact ffmpeg arguments.
vi.mock("node:child_process", async (orig) => {
  const m = await orig<typeof import("node:child_process")>();
  return { ...m, spawn: vi.fn(m.spawn) };
});
import { mkdtempSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFfmpeg, probe, mergeScenes, renderSubtitleFrame, videoFilterChain, detectSpeechBounds, logoFilter, ctaLayout, measureLoudness, transitionSeconds, sceneStarts, ctaCardFilter } from "@/lib/media/ffmpeg";
import { buildAss, RenderSettingsSchema } from "@/lib/media/subtitles";
import type { SfxEvent } from "@/lib/media/sfx";
import type { BrandLook } from "@/lib/brand/look";
import { mkdirSync, copyFileSync } from "node:fs";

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

describe("loudness", () => {
  it("normalises the merged audio to about -14 LUFS", async () => {
    await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=24:duration=4", "-f", "lavfi", "-i", "sine=frequency=440:duration=4,volume=0.05", "-shortest", "-pix_fmt", "yuv420p", p("quiet.mp4")]);
    await mergeScenes({ clips: [p("quiet.mp4")], settings, out: p("loud.mp4") });
    const lufs = await measureLoudness(p("loud.mp4"));
    expect(lufs).toBeGreaterThan(-16);
    expect(lufs).toBeLessThan(-12);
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

describe("merge v2", () => {
  beforeAll(async () => {
    await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=24:duration=2", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "2", "-pix_fmt", "yuv420p", p("silent.mp4")]);
    // 0.8 s silence, 1.2 s tone, 0.6 s silence
    await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=24:duration=2.6", "-f", "lavfi", "-i",
      "aevalsrc='if(between(t,0.8,2.0),0.5*sin(2*PI*440*t),0)':s=48000:d=2.6", "-pix_fmt", "yuv420p", "-shortest", p("speech.mp4")]);
    const sharp = (await import("sharp")).default;
    writeFileSync(p("product.png"), await sharp({ create: { width: 800, height: 800, channels: 3, background: "#e33" } }).png().toBuffer());
    writeFileSync(p("logo.png"), await sharp({ create: { width: 1000, height: 1000, channels: 4, background: { r: 255, g: 255, b: 0, alpha: 0.8 } } }).png().toBuffer());
  }, 60_000);

  it("never trims an all-silent clip", async () => {
    const b = await detectSpeechBounds(p("silent.mp4"));
    expect(b.start).toBe(0);
    expect(b.end).toBeCloseTo(2, 1);
  });

  it("finds where speech starts and ends", async () => {
    const b = await detectSpeechBounds(p("speech.mp4"));
    expect(b.start).toBeGreaterThan(0.6);
    expect(b.start).toBeLessThan(0.95);
    expect(b.end).toBeGreaterThan(1.85);
    expect(b.end).toBeLessThan(2.2);
  });


  it("merges 16:9 with a 2.5 s CTA card, a logo, trimming and progress", async () => {
    const progress: number[] = [];
    await mergeScenes({
      clips: [p("speech.mp4"), p("b.mp4")],
      trim: [{ start: 0.8, end: 2.0 }, null],
      mute: [false, true],
      logoPath: p("logo.png"),
      cta: { imagePath: p("product.png"), text: "Bấm giỏ hàng mua ngay" },
      aspect: "16:9",
      settings: RenderSettingsSchema.parse({ speed: 1.15 }),
      out: p("v2.mp4"),
      onProgress: (pct) => progress.push(pct),
    });
    const info = await probe(p("v2.mp4"));
    expect(info).toMatchObject({ width: 1920, height: 1080, hasAudio: true });
    expect(info.duration).toBeGreaterThan((1.2 + 2) / 1.15 + 2.5 - 0.25);
    expect(info.duration).toBeLessThan((1.2 + 2) / 1.15 + 2.5 + 0.25);
    expect(progress.length).toBeGreaterThan(0);
    expect(Math.max(...progress)).toBeGreaterThanOrEqual(95);
  }, 120_000);
});

describe("transitions", () => {
  it("computes transition length and clamps it for short scenes", () => {
    expect(transitionSeconds("cat", [2, 2])).toBe(0);
    expect(transitionSeconds("hoa_mo", [2])).toBe(0);
    expect(transitionSeconds("hoa_mo", [2, 2])).toBe(0.4);
    expect(transitionSeconds("chop", [2, 2])).toBe(0.3);
    expect(transitionSeconds("luot", [0.6, 2])).toBeCloseTo(0.2);
  });

  it("places scenes overlapping by the transition", () => {
    expect(sceneStarts([2, 3, 1], 0.4).map((x) => +x.toFixed(3))).toEqual([0, 1.6, 4.2]);
    expect(sceneStarts([2, 3], 0)).toEqual([0, 2]);
  });

  for (const transition of ["hoa_mo", "luot", "chop"] as const)
    it(`merges with ${transition} and shortens by one transition per join`, async () => {
      const out = p(`tr-${transition}.mp4`);
      await mergeScenes({ clips: [p("a.mp4"), p("b.mp4")], settings: { ...settings, transition }, out });
      const t = transitionSeconds(transition, [2, 2]);
      const info = await probe(out);
      expect(info.duration).toBeGreaterThan(4 - t - 0.15);
      expect(info.duration).toBeLessThan(4 - t + 0.15);
      expect(info.hasAudio).toBe(true);
    }, 120_000);

  it("keeps every scene when a clip's audio runs longer than its video", async () => {
    await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=30:duration=2", "-f", "lavfi", "-i", "sine=frequency=500:duration=2.5", "-pix_fmt", "yuv420p", p("overhang.mp4")]);
    await mergeScenes({ clips: [p("overhang.mp4"), p("b.mp4")], settings: { ...settings, transition: "hoa_mo" }, out: p("tr-overhang.mp4") });
    const { stdout } = await import("node:child_process").then((cp) => ({ stdout: cp.execFileSync(process.env.FFPROBE_PATH ?? "ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration", "-of", "csv=p=0", p("tr-overhang.mp4")]).toString() }));
    // Scene lengths come from the container (2.5 s), so the video must be padded to it: 2.5 + 2 − 0.4
    expect(Number(stdout)).toBeGreaterThan(4.1 - 0.15);
  }, 120_000);

  it("works with a very short trimmed scene, speed-up and the CTA card", async () => {
    await mergeScenes({
      clips: [p("speech.mp4"), p("b.mp4")],
      trim: [{ start: 0.8, end: 1.3 }, null],
      cta: { imagePath: p("product.png"), text: "Mua ngay" },
      settings: RenderSettingsSchema.parse({ transition: "hoa_mo", speed: 1.25 }),
      out: p("tr-short.mp4"),
    });
    const t = transitionSeconds("hoa_mo", [0.5, 2]);
    const d = (await probe(p("tr-short.mp4"))).duration;
    expect(d).toBeGreaterThan((0.5 + 2 - t) / 1.25 + 2.5 - 0.25);
    expect(d).toBeLessThan((0.5 + 2 - t) / 1.25 + 2.5 + 0.25);
  }, 120_000);
});

describe("review fixes — CTA and logo", () => {
  it("lays long CTA text out on two lines and shrinks the font to fit", () => {
    const { lines, fontSize } = ctaLayout("Giảm ngay 50% cho 100 khách đầu tiên, bấm giỏ hàng mua ngay nhé", 1080, 1920);
    expect(lines).toHaveLength(2);
    const longest = Math.max(...lines.map((l) => l.length));
    expect(fontSize * longest * 0.6).toBeLessThanOrEqual(1080 * 0.9);
  });

  it("bounds the logo by width and height", () => {
    expect(logoFilter(1080, 1920)).toBe("scale=w=194:h=230:force_original_aspect_ratio=decrease");
  });

  it("renders a CTA containing % without failing", async () => {
    await mergeScenes({
      clips: [p("b.mp4")],
      cta: { imagePath: p("product.png"), text: "Giảm 50% hôm nay \ chốt liền" },
      settings: RenderSettingsSchema.parse({}),
      out: p("pct.mp4"),
    });
    expect((await probe(p("pct.mp4"))).duration).toBeGreaterThan(4.2);
  }, 120_000);
});

describe("ctaLayout keeps every letter", () => {
  it("only collapses whitespace", () => {
    expect(ctaLayout("Mua   sắm  sale sốc", 1080, 1920).lines.join(" ")).toBe("Mua sắm sale sốc");
  });
});


describe("brand look in the merge", () => {
  const look: BrandLook = {
    kitName: "K",
    primary: "#112233",
    accent: "#F9B800",
    text: "#FFFFFF",
    heading: { family: "Montserrat", files: ["Montserrat-Regular.ttf", "Montserrat-Bold.ttf"], drawFile: "Montserrat-Bold.ttf" },
    body: { family: "Lexend", files: ["Lexend-Regular.ttf", "Lexend-Bold.ttf"], drawFile: "Lexend-Bold.ttf" },
    logo: null,
  };

  it("keeps today's CTA filter exactly when there is no look", () => {
    expect(ctaCardFilter(3, 1080, 1920, "Mua ngay", null)).toBe(
      "[3:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,drawbox=x=0:y=0:w=iw:h=ih:color=black@0.4:t=fill,drawtext=fontfile=fonts/BeVietnamPro-Bold.ttf:textfile=cta.txt:expansion=none:text_align=C:line_spacing=22:fontcolor=white:fontsize=87:borderw=5:bordercolor=black:x=(w-text_w)/2:y=(h-text_h)/2,format=yuv420p,trim=duration=2.5,setpts=PTS-STARTPTS[cv]",
    );
  });

  it("paints a primary-colour band and draws the CTA in the kit heading font and text colour", () => {
    const f = ctaCardFilter(3, 1080, 1920, "Mua ngay", look);
    expect(f).toContain("fontfile=fonts/Montserrat-Bold.ttf");
    expect(f).toContain("fontcolor=0xFFFFFF");
    // one line of 87 px: band = 87 + 2 * 0.6 * 87, centred
    expect(f).toContain("drawbox=x=0:y=(ih-191)/2:w=iw:h=191:color=0x112233@0.85:t=fill");
    expect(f.indexOf("drawbox=x=0:y=(ih")).toBeLessThan(f.indexOf("drawtext"));
  });

  it("renders the CTA card and subtitles with kit fonts, including an uploaded font dir, without missing glyphs", async () => {
    const fontsFrom = p("kit-fonts");
    mkdirSync(fontsFrom, { recursive: true });
    copyFileSync(join(process.cwd(), "assets/fonts/Lexend-Regular.ttf"), join(fontsFrom, "Mine.ttf"));
    const own: BrandLook = { ...look, heading: { family: "Montserrat", files: ["Mine.ttf"], drawFile: "Mine.ttf" } };
    const ass = buildAss([{ dialogue: "Đẹp quá trời luôn á", durationSec: 2, keytexts: ["đẹp quá"] }], settings, "9:16", own);
    writeFileSync(p("kit.ass"), ass);
    await mergeScenes({
      clips: [p("b.mp4")],
      assPath: p("kit.ass"),
      cta: { imagePath: p("product.png"), text: "Bấm giỏ hàng mua ngay" },
      look: own,
      fontsFrom,
      settings,
      out: p("kit.mp4"),
    });
    const info = await probe(p("kit.mp4"));
    expect(info.duration).toBeGreaterThan(4.2);
    expect(info.duration).toBeLessThan(4.8);
  }, 120_000);
});

describe("sfx in the merge", () => {
  const events: SfxEvent[] = [
    { sound: "whoosh-medium-medium", at: 1.5, gainDb: -9 },
    { sound: "pop-medium-in", at: 0.5, gainDb: -8 },
    { sound: "pop-medium-in", at: 2.5, gainDb: -8 },
    { sound: "shimmer-medium-bright", at: 3.2, gainDb: -9 },
  ];
  const clips = () => [p("a.mp4"), p("b.mp4")];

  it("mixes the sounds in without changing the video length", async () => {
    const lt = RenderSettingsSchema.parse({ transition: "luot" });
    await mergeScenes({ clips: clips(), settings: lt, out: p("sfx-off.mp4") });
    await mergeScenes({ clips: clips(), settings: lt, sfx: events, out: p("sfx-on.mp4") });
    const off = await probe(p("sfx-off.mp4"));
    const on = await probe(p("sfx-on.mp4"));
    expect(on.hasAudio).toBe(true);
    expect(Math.abs(on.duration - off.duration)).toBeLessThanOrEqual(0.05);
  }, 120_000);

  it("skips a sound whose file is missing and still merges", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad = [{ sound: "nope" as SfxEvent["sound"], at: 1, gainDb: -8 }, events[1]];
    await mergeScenes({ clips: clips(), settings, sfx: bad, out: p("sfx-missing.mp4") });
    expect((await probe(p("sfx-missing.mp4"))).hasAudio).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  }, 120_000);

  it("builds the same ffmpeg args with sfx undefined, empty, or all files missing", async () => {
    const argsOf = async (sfx?: SfxEvent[]) => {
      const spy = vi.mocked(cp.spawn);
      spy.mockClear();
      await mergeScenes({ clips: clips(), settings, sfx, out: p("sfx-args.mp4") });
      return (spy.mock.calls.find((c) => c[0] === (process.env.FFMPEG_PATH ?? "ffmpeg"))![1] as string[]).join(" ");
    };
    const none = await argsOf(undefined);
    expect(await argsOf([])).toBe(none);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await argsOf([{ sound: "nope" as SfxEvent["sound"], at: 1, gainDb: -8 }])).toBe(none);
    warn.mockRestore();
    expect(await argsOf(events)).not.toBe(none);
  }, 180_000);

  it("skips an unreadable (garbage) sound file like a missing one and still merges", async () => {
    const sfxDir = join(dir, "junk-sounds");
    mkdirSync(sfxDir);
    for (const f of ["pop-medium-in.wav", "whoosh-medium-medium.wav"]) writeFileSync(join(sfxDir, f), Buffer.from("this is not audio at all, just junk bytes".repeat(20)));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const spy = vi.mocked(cp.spawn);
    spy.mockClear();
    await mergeScenes({ clips: clips(), settings, sfx: [events[0], events[1]], sfxDir, out: p("sfx-garbage.mp4") });
    const ff = (spy.mock.calls.find((c) => c[0] === (process.env.FFMPEG_PATH ?? "ffmpeg"))![1] as string[]).join(" ");
    expect(ff).not.toContain("amix=inputs=2:duration=first:dropout_transition=0:normalize=0[asfx]");
    expect(ff).not.toContain("junk-sounds");
    expect((await probe(p("sfx-garbage.mp4"))).hasAudio).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  }, 120_000);
});
