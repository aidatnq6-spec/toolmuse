import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { planSfx, SOUNDS, SFX_DIR, SFX_GAIN_DB, KEYTEXT_POP_SECONDS, type SoundId } from "@/lib/media/sfx";
import { buildAss, keytextTimes, RenderSettingsSchema } from "@/lib/media/subtitles";

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 3);
const base = { durations: [4, 4, 4], transition: "cat" as const, t: 0, speed: 1, keytextMoments: [], ctaStart: null };

describe("SOUNDS", () => {
  it("lists the 7 bundled files, all present", () => {
    expect(Object.keys(SOUNDS)).toHaveLength(7);
    for (const s of Object.values(SOUNDS)) expect(existsSync(join(SFX_DIR, s.file))).toBe(true);
  });
  it("carries the spec's sync points and levels", () => {
    expect(SOUNDS["whoosh-medium-soft"]).toMatchObject({ syncAt: 0.229, underVoiceDb: -2 });
    expect(SOUNDS["whoosh-fast-hard"]).toMatchObject({ syncAt: 0.092, underVoiceDb: -4 });
    expect(SOUNDS["shimmer-medium-bright"]).toMatchObject({ syncAt: 0.011, underVoiceDb: -3 });
  });
});

describe("planSfx scene changes", () => {
  it("hard cut: a whoosh at each cut, minus the sync offset, gain = level + SFX_GAIN_DB", () => {
    const ev = planSfx(base);
    expect(ev.map((e) => e.sound)).toEqual(["whoosh-fast-soft", "whoosh-fast-soft"]);
    near(ev[0].at, 4 - 0.099);
    near(ev[1].at, 8 - 0.099);
    near(ev[0].gainDb, -2 - 6);
  });
  it("xfade: the moment is the middle of the transition and the sound follows the transition", () => {
    const ev = planSfx({ ...base, transition: "hoa_mo", t: 0.4 });
    expect(ev.map((e) => e.sound)).toEqual(["whoosh-medium-soft", "whoosh-medium-soft"]);
    near(ev[0].at, 3.6 + 0.2 - 0.229);
    near(ev[1].at, 7.2 + 0.2 - 0.229);
    expect(planSfx({ ...base, transition: "luot", t: 0.4 })[0].sound).toBe("whoosh-medium-medium");
    expect(planSfx({ ...base, transition: "chop", t: 0.3 })[0].sound).toBe("whoosh-fast-hard");
  });
  it("divides moments by speed", () => {
    near(planSfx({ ...base, speed: 1.25 })[0].at, 4 / 1.25 - 0.099);
  });
  it("clamps a start before 0 to 0", () => {
    near(planSfx({ ...base, durations: [0.05, 4] })[0].at, 0);
  });
  it("one scene has no scene change", () => {
    expect(planSfx({ ...base, durations: [4] })).toEqual([]);
  });
});

describe("planSfx keytext and CTA", () => {
  it("alternates the two pops and applies the sync offset", () => {
    const ev = planSfx({ ...base, durations: [20], keytextMoments: [1, 3, 5] });
    expect(ev.map((e) => e.sound)).toEqual(["pop-medium-in", "pop-large-in", "pop-medium-in"]);
    near(ev[0].at, 1 - 0.011);
  });
  it("puts a shimmer at the CTA start and keeps events sorted", () => {
    const ev = planSfx({ ...base, durations: [4, 4], keytextMoments: [2], ctaStart: 8 });
    expect(ev.map((e) => e.sound)).toEqual(["pop-medium-in", "whoosh-fast-soft", "shimmer-medium-bright"]);
    expect(ev.map((e) => e.at)).toEqual([...ev.map((e) => e.at)].sort((a, b) => a - b));
    near(ev[2].at, 8 - 0.011);
  });
  it("drops a pop within 0.3 s of a cut, keeps one 0.5 s after", () => {
    const dropped = planSfx({ ...base, keytextMoments: [4.15] });
    expect(dropped.map((e) => e.sound)).toEqual(["whoosh-fast-soft", "whoosh-fast-soft"]);
    const kept = planSfx({ ...base, keytextMoments: [4.5] });
    expect(kept.map((e) => e.sound)).toContain("pop-medium-in");
  });
  it("alternates the pops over the ones kept only", () => {
    const ev = planSfx({ ...base, keytextMoments: [1, 4.1, 5, 6] });
    expect(ev.filter((e) => e.sound.startsWith("pop")).map((e) => e.sound)).toEqual(["pop-medium-in", "pop-large-in", "pop-medium-in"]);
  });
  it("shimmer gain is SFX_GAIN_DB only, pops and whooshes keep the under-voice level", () => {
    const ev = planSfx({ ...base, durations: [4, 4], keytextMoments: [2], ctaStart: 8 });
    expect(ev.find((e) => e.sound === "shimmer-medium-bright")!.gainDb).toBe(SFX_GAIN_DB);
    expect(ev.find((e) => e.sound === "pop-medium-in")!.gainDb).toBe(-2 + SFX_GAIN_DB);
    expect(ev.find((e) => e.sound === "whoosh-fast-soft")!.gainDb).toBe(-2 + SFX_GAIN_DB);
  });
  it("drops moments past the end of the video", () => {
    expect(planSfx({ ...base, durations: [4], keytextMoments: [4.5] })).toEqual([]);
    expect(planSfx({ ...base, durations: [4], keytextMoments: [5], ctaStart: 4 }).map((e) => e.sound)).toEqual(["shimmer-medium-bright", "pop-medium-in"]);
  });
});

const GOLDEN = "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Be Vietnam Pro,66,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,6,2,2,80,80,300,1\nStyle: Keytext,Be Vietnam Pro,106,&H0000D7FF,&H0000D7FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,6,2,8,80,80,380,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:00.00,0:00:02.25,Default,,0,0,0,,HÔM NAY GIẢM GIÁ 50% CHO MỌI ĐƠN HÀNG.\nDialogue: 0,0:00:02.25,0:00:02.88,Default,,0,0,0,,{\\c&H00D7FF&}MUA LIỀN ĐI NHA!\nDialogue: 1,0:00:00.47,0:00:01.43,Keytext,,0,0,0,,{\\fscx80\\fscy80\\t(0,150,\\fscx100\\fscy100)\\fad(0,150)}GIẢM GIÁ 50%\nDialogue: 1,0:00:01.92,0:00:02.88,Keytext,,0,0,0,,{\\fscx80\\fscy80\\t(0,150,\\fscx100\\fscy100)\\fad(0,150)}MUA LIỀN\nDialogue: 0,0:00:02.88,0:00:05.28,Default,,0,0,0,,ÁO THUN MÁT MẺ GIÁ CHỈ 99K\nDialogue: 1,0:00:02.88,0:00:03.84,Keytext,,0,0,0,,{\\fscx80\\fscy80\\t(0,150,\\fscx100\\fscy100)\\fad(0,150)}ÁO THUN\nDialogue: 1,0:00:04.32,0:00:05.28,Keytext,,0,0,0,,{\\fscx80\\fscy80\\t(0,150,\\fscx100\\fscy100)\\fad(0,150)}99K\n";
const fixture = [
  { dialogue: "Hôm nay giảm giá 50% cho mọi đơn hàng. Mua liền đi nha!", durationSec: 4, start: 0, keytexts: ["giảm giá 50%", "mua liền"] },
  { dialogue: "Áo thun mát mẻ giá chỉ 99k", durationSec: 3, start: 3.6, keytexts: ["99k", "Áo thun"] },
];

describe("keytextTimes", () => {
  const s = RenderSettingsSchema.parse({ speed: 1.25, subtitleStyle: "tiktok" });
  it("buildAss output is unchanged", () => {
    expect(buildAss(fixture, s)).toBe(GOLDEN);
  });
  it("returns the start of each keytext on the ASS (sped-up) timeline", () => {
    const times = keytextTimes(fixture, s);
    expect(times).toHaveLength(4);
    const ass = buildAss(fixture, s).split("\n").filter((l) => l.includes(",Keytext,,"));
    const starts = ass.map((l) => l.split(",")[1]);
    expect(times.map((x) => x.toFixed(2))).toEqual(starts.map((x) => { const [h, m, sc] = x.split(":"); return (Number(h) * 3600 + Number(m) * 60 + Number(sc)).toFixed(2); }));
  });
  it("is empty when keytext is off", () => {
    expect(keytextTimes(fixture, RenderSettingsSchema.parse({ keytext: false }))).toEqual([]);
  });
  it("sfx defaults to true", () => {
    expect(RenderSettingsSchema.parse({}).sfx).toBe(true);
  });
  it("pop reaches full size 0.15 s after the start", () => {
    expect(KEYTEXT_POP_SECONDS).toBe(0.15);
  });
});

const _id: SoundId = "pop-large-in";
void _id;
