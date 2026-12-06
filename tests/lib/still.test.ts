import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import sharp from "sharp";
import { generateStillImage } from "@/lib/google/still";
import { mockStillImage } from "@/lib/media/mock";
import { MSG } from "@/lib/google/errors";

const png = Buffer.from("iVBORw0KGgo=", "base64");
const aiWith = (res: unknown) => {
  const generateContent = vi.fn().mockResolvedValue(res);
  return { ai: { models: { generateContent } } as unknown as GoogleGenAI, generateContent };
};

describe("generateStillImage", () => {
  it("asks for the aspect and sends no photo parts when there are none", async () => {
    const { ai, generateContent } = aiWith({ candidates: [{ content: { parts: [{ inlineData: { data: png.toString("base64") } }] } }] });
    const out = await generateStillImage(ai, [], "vẽ", "4:5");
    expect(out.equals(png)).toBe(true);
    const req = generateContent.mock.calls[0][0];
    expect(req.config.imageConfig).toEqual({ aspectRatio: "4:5" });
    expect(req.contents[0].parts).toEqual([{ text: "vẽ" }]);
  });

  it("sends reference photos before the prompt", async () => {
    const { ai, generateContent } = aiWith({ candidates: [{ content: { parts: [{ inlineData: { data: png.toString("base64") } }] } }] });
    await generateStillImage(ai, [Buffer.from("a"), Buffer.from("b")], "vẽ", "16:9");
    expect(generateContent.mock.calls[0][0].contents[0].parts).toHaveLength(3);
  });

  it("reports a blocked image", async () => {
    const { ai } = aiWith({ promptFeedback: { blockReason: "SAFETY" } });
    await expect(generateStillImage(ai, [], "vẽ", "1:1")).rejects.toThrow(MSG.blockedScene);
  });
});

describe("mockStillImage", () => {
  it("makes a plain frame of the right size without photos", async () => {
    expect(await sharp(await mockStillImage([], 0, "4:5")).metadata()).toMatchObject({ format: "png", width: 1080, height: 1350 });
  });
});
