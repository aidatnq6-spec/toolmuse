import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { generateSceneImage } from "@/lib/google/image";
import { buildImagePrompt, FIXED_CONSTRAINT } from "@/lib/project/prompts";
import { ProjectConfigSchema } from "@/lib/project/options";
import { validConfig } from "../helpers/fixtures";

const config = ProjectConfigSchema.parse(validConfig);
const scene = { description: "Cô gái cầm con dê nỉ trong phòng khách", camera: "trung cảnh", action: "giơ sản phẩm lên", dialogue: "lời" };
const refs = { character: [Buffer.from([1])], product: [Buffer.from([2]), Buffer.from([3])] };
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

const fakeAi = (response: unknown) => {
  const generateContent = vi.fn().mockResolvedValue(response);
  return { ai: { models: { generateContent } } as unknown as GoogleGenAI, generateContent };
};
const imageResponse = { candidates: [{ content: { parts: [{ text: "ok" }, { inlineData: { mimeType: "image/png", data: png.toString("base64") } }] } }] };

describe("buildImagePrompt", () => {
  it("combines scene, style, mood, face mode and the fixed constraint", () => {
    const p = buildImagePrompt(scene, config);
    for (const part of [scene.description, scene.camera, scene.action, "Vlog thực tế", "Vui tươi, năng lượng", FIXED_CONSTRAINT, "9:16"]) {
      expect(p).toContain(part);
    }
  });
});

describe("generateSceneImage", () => {
  it("returns the image bytes and sends character then product references at 9:16", async () => {
    const { ai, generateContent } = fakeAi(imageResponse);
    expect((await generateSceneImage(ai, refs, scene, config)).equals(png)).toBe(true);
    const call = generateContent.mock.calls[0][0];
    const inline = call.contents[0].parts.filter((p: { inlineData?: { data: string } }) => p.inlineData).map((p: { inlineData: { data: string } }) => p.inlineData.data);
    expect(inline).toEqual([Buffer.from([1]), Buffer.from([2]), Buffer.from([3])].map((b) => b.toString("base64")));
    expect(call.config.imageConfig.aspectRatio).toBe("9:16");
  });

  it("reports a safety block as a content refusal", async () => {
    const { ai } = fakeAi({ candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [] } }] });
    await expect(generateSceneImage(ai, refs, scene, config)).rejects.toMatchObject({ userMessage: "Google từ chối nội dung cảnh này, hãy sửa mô tả" });
  });

  it("reports a blocked prompt as a content refusal", async () => {
    const { ai } = fakeAi({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" }, candidates: [] });
    await expect(generateSceneImage(ai, refs, scene, config)).rejects.toMatchObject({ userMessage: "Google từ chối nội dung cảnh này, hãy sửa mô tả" });
  });

  it("reports a response without an image", async () => {
    const { ai } = fakeAi({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "xin lỗi" }] } }] });
    await expect(generateSceneImage(ai, refs, scene, config)).rejects.toMatchObject({ userMessage: "Không tạo được ảnh, vui lòng thử lại" });
  });
});

describe("generateSceneImage v2", () => {
  it("leaves out product photos when the scene has no product", async () => {
    const { ai, generateContent } = fakeAi(imageResponse);
    await generateSceneImage(ai, refs, { ...scene, hasProduct: false }, config);
    const inline = generateContent.mock.calls[0][0].contents[0].parts.filter((p: { inlineData?: unknown }) => p.inlineData);
    expect(inline).toHaveLength(1);
  });
  it("asks for 16:9 when the project is landscape and includes the global style", async () => {
    const { ai, generateContent } = fakeAi(imageResponse);
    await generateSceneImage(ai, refs, scene, { ...config, aspectRatio: "16:9" }, "Ánh sáng ấm");
    const call = generateContent.mock.calls[0][0];
    expect(call.config.imageConfig.aspectRatio).toBe("16:9");
    expect(JSON.stringify(call.contents)).toContain("Phong cách chung: Ánh sáng ấm");
  });
});
