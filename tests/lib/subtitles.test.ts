import { describe, it, expect } from "vitest";
import { buildAss, splitLines, assTime, RenderSettingsSchema } from "@/lib/media/subtitles";

const settings = RenderSettingsSchema.parse({ subtitles: true, fontSize: "vua", position: "duoi", musicVolume: 0.15, speed: 1, subtitleStyle: "co_dien" });
const dialogueEvents = (ass: string) => ass.split("\n").filter((l) => l.startsWith("Dialogue:"));

describe("assTime", () => {
  it("formats H:MM:SS.cc", () => {
    expect(assTime(0)).toBe("0:00:00.00");
    expect(assTime(65.5)).toBe("0:01:05.50");
  });
});

describe("splitLines", () => {
  it("splits on sentence ends and wraps at 42 characters on word boundaries", () => {
    expect(splitLines("Xinh lắm luôn á nha. Mua liền đi mấy bạn!")).toEqual(["Xinh lắm luôn á nha.", "Mua liền đi mấy bạn!"]);
    const long = "một hai ba bốn năm sáu bảy tám chín mười mười một mười hai mười ba";
    const lines = splitLines(long);
    expect(lines.every((l) => l.length <= 42)).toBe(true);
    expect(lines.join(" ")).toBe(long);
  });
});

describe("buildAss", () => {
  it("gives each line a share of the scene proportional to its length", () => {
    const ass = buildAss([{ dialogue: "Xinh lắm luôn á nha. Mua liền đi mấy bạn!", durationSec: 10 }], settings);
    const events = dialogueEvents(ass);
    expect(events).toHaveLength(2);
    expect(events[0]).toContain("0:00:00.00,0:00:05.00");
    expect(events[1]).toContain("0:00:05.00,0:00:10.00");
  });

  it("offsets later scenes and skips scenes without dialogue", () => {
    const ass = buildAss([{ dialogue: "", durationSec: 8 }, { dialogue: "Chào cả nhà", durationSec: 4 }], settings);
    expect(dialogueEvents(ass)).toEqual([expect.stringContaining("0:00:08.00,0:00:12.00")]);
  });

  it("divides times by the playback speed", () => {
    const ass = buildAss([{ dialogue: "Chào cả nhà", durationSec: 10 }], { ...settings, speed: 1.25 });
    expect(dialogueEvents(ass)[0]).toContain("0:00:00.00,0:00:08.00");
  });

  it("keeps Vietnamese text byte-exact and uses Be Vietnam Pro", () => {
    const text = "Đẹp quá trời luôn á, ưng dữ!";
    const ass = buildAss([{ dialogue: text, durationSec: 5 }], settings);
    expect(ass).toContain(text);
    expect(ass).toContain("Be Vietnam Pro");
  });

  it("escapes ASS override braces in user text", () => {
    const ass = buildAss([{ dialogue: "Giá {sốc} luôn", durationSec: 5 }], settings);
    expect(dialogueEvents(ass)[0]).not.toContain("{sốc}");
  });
});

describe("buildAss v2 styles and positions", () => {
  const s = (over: Record<string, unknown>) => RenderSettingsSchema.parse({ ...over });
  const style = (ass: string) => ass.split("\n").find((l) => l.startsWith("Style: Default"))!.split(",");

  it("TikTok style upper-cases text, is bold and makes every second line yellow", () => {
    const ass = buildAss([{ dialogue: "Xinh lắm luôn á nha. Mua liền đi mấy bạn!", durationSec: 6 }], s({ subtitleStyle: "tiktok" }));
    const ev = dialogueEvents(ass);
    expect(ev[0]).toContain("XINH LẮM LUÔN Á NHA.");
    expect(ev[1]).toContain(String.raw`{\c&H00D7FF&}MUA LIỀN ĐI MẤY BẠN!`);
    expect(style(ass)[7]).toBe("-1");
  });

  it("Cổ điển keeps case and is not bold; Nền đen draws an opaque box", () => {
    const classic = buildAss([{ dialogue: "Chào cả nhà", durationSec: 3 }], s({ subtitleStyle: "co_dien" }));
    expect(dialogueEvents(classic)[0]).toContain("Chào cả nhà");
    expect(style(classic)[7]).toBe("0");
    expect(style(buildAss([{ dialogue: "x", durationSec: 1 }], s({ subtitleStyle: "nen_den" })))[15]).toBe("3");
  });

  it("maps Trên/Giữa/Dưới to ASS alignment 8/5/2", () => {
    expect(style(buildAss([], s({ position: "tren" })))[18]).toBe("8");
    expect(style(buildAss([], s({ position: "giua" })))[18]).toBe("5");
    expect(style(buildAss([], s({ position: "duoi" })))[18]).toBe("2");
  });

  it("uses a landscape canvas for 16:9", () => {
    const ass = buildAss([], s({}), "16:9");
    expect(ass).toContain("PlayResX: 1920");
    expect(ass).toContain("PlayResY: 1080");
  });

  it("accepts the new settings with their defaults", () => {
    expect(s({})).toMatchObject({ trimSilence: false, subtitleStyle: "tiktok", ctaEnd: false, ctaText: "Bấm giỏ hàng mua ngay" });
    expect(s({ speed: 1.15 }).speed).toBe(1.15);
    expect(s({})).toMatchObject({ keytext: true, transition: "cat" });
    expect(s({ transition: "chop" }).transition).toBe("chop");
    expect(RenderSettingsSchema.safeParse({ transition: "zoom" }).success).toBe(false);
  });
});
