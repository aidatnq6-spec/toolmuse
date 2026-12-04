import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { buildCaptionPrompt, fixHashtagYears, generateCaption, normalizeHashtags, truncateCaption, upcomingTetYear } from "@/lib/google/caption";
import { ProjectConfigSchema } from "@/lib/project/options";
import { validConfig } from "../helpers/fixtures";

const config = ProjectConfigSchema.parse(validConfig);
const scenes = [{ description: "d", camera: "c", action: "a", dialogue: "Mấy bạn ơi" }];
const fakeAi = (response: unknown) =>
  ({ models: { generateContent: vi.fn().mockResolvedValue(response) } }) as unknown as GoogleGenAI;

describe("normalizeHashtags", () => {
  it("adds #, removes spaces and dedupes case-insensitively", () => {
    expect(normalizeHashtags(["tet", "#Tet", "trang tri tet"])).toEqual(["#tet", "#trangtritet"]);
  });
  it("keeps at most 10 and drops empties", () => {
    expect(normalizeHashtags(["", "#", ...Array.from({ length: 15 }, (_, i) => `tag${i}`)])).toHaveLength(10);
  });
});

describe("upcomingTetYear", () => {
  it("is next year from March on, this year in January–February", () => {
    expect(upcomingTetYear(new Date("2026-12-01T10:00:00+07:00"))).toBe(2027);
    expect(upcomingTetYear(new Date("2027-01-20T10:00:00+07:00"))).toBe(2027);
    expect(upcomingTetYear(new Date("2027-03-01T10:00:00+07:00"))).toBe(2028);
  });
});

describe("fixHashtagYears", () => {
  const now = new Date("2026-12-01T10:00:00+07:00");
  it("moves past years in Tết hashtags to the upcoming Tết and other past years to this year", () => {
    expect(fixHashtagYears(["#tet2024", "#sale2023", "#tet2027", "#xuhuong"], now)).toEqual(["#tet2027", "#sale2026", "#tet2027", "#xuhuong"]);
  });
  it("leaves numbers that are not years alone", () => {
    expect(fixHashtagYears(["#top10", "#size42"], now)).toEqual(["#top10", "#size42"]);
  });
});

describe("buildCaptionPrompt", () => {
  it("tells Gemini today's date and the upcoming Tết year", () => {
    const p = buildCaptionPrompt(config, scenes, new Date("2026-12-01T10:00:00+07:00"));
    expect(p).toContain("Hôm nay là 01/12/2026");
    expect(p).toContain("Tết sắp tới là Tết 2027");
  });
});

describe("truncateCaption", () => {
  it("cuts captions over 300 characters at a word boundary", () => {
    const out = truncateCaption("xinh ".repeat(100));
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out.endsWith("xinh")).toBe(true);
  });
});

describe("generateCaption", () => {
  it("returns a normalised caption and hashtags", async () => {
    const ai = fakeAi({ text: JSON.stringify({ caption: "Dê nỉ xinh lắm nha", hashtags: ["tet", "#Tet"] }) });
    expect(await generateCaption(ai, config, scenes)).toEqual({ caption: "Dê nỉ xinh lắm nha", hashtags: ["#tet"] });
  });
  it("throws a user-facing error on bad output", async () => {
    await expect(generateCaption(fakeAi({ text: "nope" }), config, scenes)).rejects.toMatchObject({ userMessage: "Không tạo được caption, vui lòng thử lại" });
  });
});
