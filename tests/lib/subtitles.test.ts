import { describe, it, expect } from "vitest";
import { buildAss, splitLines, assTime, RenderSettingsSchema } from "@/lib/media/subtitles";
import type { BrandLook } from "@/lib/brand/look";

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

describe("buildAss start times and keytext", () => {
  const s = (over: Record<string, unknown>) => RenderSettingsSchema.parse({ subtitleStyle: "co_dien", ...over });
  const kt = (ass: string) => ass.split("\n").filter((l) => l.startsWith("Dialogue: 1,") && l.includes(",Keytext,"));

  it("uses explicit scene starts (transitions overlap scenes)", () => {
    const ass = buildAss([{ dialogue: "Một", durationSec: 2, start: 0 }, { dialogue: "Hai", durationSec: 2, start: 1.6 }], s({ keytext: false }));
    expect(dialogueEvents(ass)[1]).toContain("0:00:01.60,0:00:03.60");
  });

  it("ends a scene's last subtitle when the next scene starts, so lines never stack during a transition", () => {
    const ass = buildAss([{ dialogue: "Một", durationSec: 2, start: 0 }, { dialogue: "Hai", durationSec: 2, start: 1.6 }], s({ keytext: false }));
    expect(dialogueEvents(ass)[0]).toContain("0:00:00.00,0:00:01.60");
  });

  it("shows a keytext upper-cased for 1.2 s at the moment it is spoken", () => {
    const ass = buildAss([{ dialogue: "Hôm nay giảm giá 50% cho mọi đơn", durationSec: 4, keytexts: ["giảm giá 50%"] }], s({}));
    const [line] = kt(ass);
    expect(line).toContain("GIẢM GIÁ 50%");
    // "giảm giá 50%" starts at char 8 of 32 → 1.0 s
    expect(line).toContain("0:00:01.00,0:00:02.20");
    expect(line).toContain(String.raw`\t(0,150,\fscx100\fscy100)`);
  });

  it("never overlaps two keytexts", () => {
    // "mua một" 0–1.2 s kept; "tặng một" (~0.55 s) overlaps → skipped; "thôi" moved to 0.8 s to fit → overlaps → skipped
    const ass = buildAss([{ dialogue: "Mua một tặng một hôm nay thôi", durationSec: 2, keytexts: ["mua một", "tặng một", "thôi"] }], s({}));
    const lines = kt(ass);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("MUA MỘT");
  });

  it("writes keytext only when subtitles are off, and nothing when keytext is off", () => {
    const scene = { dialogue: "Giá chỉ 99k", durationSec: 3, keytexts: ["99k"] };
    const onlyKt = buildAss([scene], s({ subtitles: false }));
    expect(dialogueEvents(onlyKt).filter((l) => l.includes(",Default,"))).toHaveLength(0);
    expect(kt(onlyKt)).toHaveLength(1);
    expect(kt(buildAss([scene], s({ keytext: false })))).toHaveLength(0);
  });

  it("puts keytext opposite the subtitles", () => {
    const align = (pos: string) => buildAss([], s({ position: pos })).split("\n").find((l) => l.startsWith("Style: Keytext"))!.split(",")[18];
    expect(align("duoi")).toBe("8");
    expect(align("giua")).toBe("8");
    expect(align("tren")).toBe("2");
  });

  it("shows phrases in spoken order even when given most-important first", () => {
    const ass = buildAss([{ dialogue: "Áo thun mát mẻ giá chỉ 99k", durationSec: 4, keytexts: ["99k", "Áo thun"] }], s({}));
    const lines = kt(ass);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("ÁO THUN");
    expect(lines[1]).toContain("99K");
  });

  it("moves a phrase at the end of the line earlier so it fits in the scene", () => {
    const ass = buildAss([{ dialogue: "Giá chỉ 99k", durationSec: 3, keytexts: ["99k"] }], s({}));
    expect(kt(ass)[0]).toContain("0:00:01.80,0:00:03.00");
  });

  it("skips keytext in a scene too short to read it", () => {
    expect(kt(buildAss([{ dialogue: "99k", durationSec: 0.4, keytexts: ["99k"] }], s({})))).toHaveLength(0);
  });

  it("divides keytext times by the playback speed", () => {
    const ass = buildAss([{ dialogue: "Giá 99k", durationSec: 5, keytexts: ["Giá"] }], s({ speed: 1.25 }));
    expect(kt(ass)[0]).toContain("0:00:00.00,0:00:00.96");
  });
});

describe("buildAss with a brand look", () => {
  const look: BrandLook = {
    kitName: "K",
    primary: "#112233",
    accent: "#F9B800",
    text: "#FFFFFF",
    heading: { family: "Montserrat", files: ["Montserrat-Regular.ttf", "Montserrat-Bold.ttf"], drawFile: "Montserrat-Bold.ttf" },
    body: { family: "Lexend", files: ["Lexend-Regular.ttf", "Lexend-Bold.ttf"], drawFile: "Lexend-Bold.ttf" },
    logo: null,
  };
  const styleOf = (ass: string, name: string) => ass.split("\n").find((l) => l.startsWith(`Style: ${name},`))!.slice(7).split(",");
  const scenes = [{ dialogue: "Một hai ba. Bốn năm sáu. Bảy tám chín", durationSec: 6, keytexts: ["bốn năm"] }];
  const tiktok = RenderSettingsSchema.parse({ subtitleStyle: "tiktok" });

  it("is unchanged without a look", () => {
    expect(buildAss(scenes, tiktok, "9:16", null)).toBe(buildAss(scenes, tiktok));
    expect(buildAss(scenes, tiktok, "16:9", null)).toBe(buildAss(scenes, tiktok, "16:9"));
  });

  it("uses the kit fonts and accent", () => {
    const ass = buildAss(scenes, tiktok, "9:16", look);
    expect(styleOf(ass, "Default")[1]).toBe("Lexend");
    expect(styleOf(ass, "Keytext")[1]).toBe("Montserrat");
    expect(styleOf(ass, "Keytext")[3]).toBe("&H0000B8F9");
    expect(styleOf(ass, "Keytext")[4]).toBe("&H0000B8F9");
    expect(ass).toContain(String.raw`{\c&H00B8F9&}`);
    expect(ass).not.toContain(String.raw`{\c&H00D7FF&}`);
  });
});
