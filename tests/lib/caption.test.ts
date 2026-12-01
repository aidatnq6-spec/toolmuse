import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { generateCaption, normalizeHashtags, truncateCaption } from "@/lib/google/caption";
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
