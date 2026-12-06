import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { buildIdeasPrompt, buildStillPrompt, fitIdeas, generateIdeas, offlineIdeas, type IdeaInput } from "@/lib/images/ideas";
import { PURPOSES, IMAGE_SIZE } from "@/lib/images/purposes";

const input = (over: Partial<IdeaInput> = {}): IdeaInput => ({
  purpose: "thumbnail",
  prompt: "Review máy lọc nước Kangaroo",
  count: 4,
  withText: true,
  position: "giua",
  hasCharacter: false,
  hasProduct: true,
  ...over,
});
const idea = (n: number) => ({ idea: `ý tưởng ${n}`, headline: `Tiêu đề ${n}`, subline: "Mua ngay" });

describe("purposes", () => {
  it("has the agreed defaults", () => {
    expect(PURPOSES.post).toMatchObject({ label: "Ảnh đăng bài", aspects: ["4:5", "1:1"], text: false, position: "duoi" });
    expect(PURPOSES.ad).toMatchObject({ label: "Ảnh quảng cáo", aspects: ["1:1", "4:5", "9:16"], text: true, position: "tren" });
    expect(PURPOSES.thumbnail).toMatchObject({ label: "Thumbnail YouTube", aspects: ["16:9"], text: true, position: "giua" });
    expect(IMAGE_SIZE).toEqual({ "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080], "4:5": [1080, 1350] });
  });
});

describe("fitIdeas", () => {
  it("fills missing ideas with marked variations", () => {
    const out = fitIdeas([idea(1), idea(2)], input());
    expect(out).toHaveLength(4);
    expect(out[2].idea).toBe("ý tưởng 1 (biến thể 1)");
    expect(out[3].idea).toBe("ý tưởng 2 (biến thể 2)");
  });

  it("drops extra ideas", () => {
    expect(fitIdeas([1, 2, 3, 4, 5, 6].map(idea), input({ count: 3 }))).toHaveLength(3);
  });

  it("clears text when text is off, and the CTA unless it is an ad", () => {
    expect(fitIdeas([idea(1)], input({ withText: false, count: 3 })).every((i) => i.headline === null && i.subline === null)).toBe(true);
    expect(fitIdeas([idea(1)], input({ count: 3 }))[0].subline).toBeNull();
    expect(fitIdeas([idea(1)], input({ purpose: "ad", count: 3 }))[0].subline).toBe("Mua ngay");
  });

  it("cuts headline and CTA to their limits", () => {
    const [i] = fitIdeas([{ idea: "x", headline: "a".repeat(80), subline: "b".repeat(30) }], input({ purpose: "ad", count: 3 }));
    expect(i.headline).toHaveLength(60);
    expect(i.subline).toHaveLength(24);
  });

  it("fails when the model gave no idea", () => {
    expect(() => fitIdeas([], input())).toThrow("Không nghĩ được ý tưởng ảnh, vui lòng thử lại");
  });
});

describe("prompts", () => {
  it("asks for the right number of distinct ideas with room for text", () => {
    const p = buildIdeasPrompt(input());
    expect(p).toContain("4");
    expect(p).toContain("giữa");
    expect(p).toContain("Review máy lọc nước Kangaroo");
  });

  it("does not ask for text when text is off", () => {
    expect(buildIdeasPrompt(input({ withText: false }))).not.toMatch(/tiêu đề/i);
  });

  it("always forbids text in the drawn image and leaves room where the text goes", () => {
    const p = buildStillPrompt(idea(1), { purpose: "post", withText: true, position: "duoi", hasCharacter: true, hasProduct: true });
    expect(p).toContain("Không vẽ bất kỳ chữ");
    expect(p).toContain("phần dưới");
    expect(buildStillPrompt(idea(1), { purpose: "post", withText: false, position: "duoi", hasCharacter: false, hasProduct: false })).toContain("Không vẽ bất kỳ chữ");
  });
});

describe("generateIdeas", () => {
  it("asks Gemini for JSON and returns exactly count ideas", async () => {
    const generateContent = vi.fn().mockResolvedValue({ text: JSON.stringify({ ideas: [idea(1), idea(2), idea(3)] }) });
    const ai = { models: { generateContent } } as unknown as GoogleGenAI;
    const out = await generateIdeas(ai, input());
    expect(out).toHaveLength(4);
    expect(generateContent.mock.calls[0][0].config.responseMimeType).toBe("application/json");
  });
});

describe("offlineIdeas", () => {
  it("makes count distinct ideas", () => {
    const out = offlineIdeas(input({ count: 5, purpose: "ad" }));
    expect(new Set(out.map((i) => i.idea)).size).toBe(5);
    expect(out[0].subline).toBe("Mua ngay");
  });
});
