import { describe, it, expect } from "vitest";
import { buildAss, splitLines, assTime, RenderSettingsSchema } from "@/lib/media/subtitles";

const settings = RenderSettingsSchema.parse({ subtitles: true, fontSize: "vua", position: "duoi", musicVolume: 0.15, speed: 1 });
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
