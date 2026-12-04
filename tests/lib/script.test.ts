import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { generateScript } from "@/lib/google/script";
import { mapGoogleError } from "@/lib/google/errors";
import { ProjectConfigSchema, getTemplate } from "@/lib/project/options";

const config = ProjectConfigSchema.parse({
  templateId: "review", faceMode: "lo_mat", visualStyle: "Vlog thực tế", mood: "Vui tươi, năng lượng", idea: "",
  productName: "Dê nỉ", dialogue: true, region: "nam", voice: "nu", speechRate: 1, speechMode: "tu_nhien", sceneCount: 4,
});
const template = getTemplate("review")!;
const scene = (i: number) => ({ description: `cảnh ${i}`, camera: "cận", action: "cầm", dialogue: `lời ${i}` });
const fakeAi = (response: unknown) => {
  const generateContent = vi.fn().mockResolvedValue(response);
  return { ai: { models: { generateContent } } as unknown as GoogleGenAI, generateContent };
};
const refs = [{ mime: "image/jpeg", data: Buffer.from([1, 2, 3]) }];

describe("generateScript", () => {
  it("returns the scenes and sends the reference images as inline data", async () => {
    const { ai, generateContent } = fakeAi({ text: JSON.stringify({ scenes: [1, 2, 3, 4].map(scene) }) });
    const { scenes } = await generateScript(ai, config, template, refs);
    expect(scenes).toHaveLength(4);
    expect(scenes[0]).toEqual({ ...scene(1), title: "" });
    const call = generateContent.mock.calls[0][0];
    expect(call.config.responseMimeType).toBe("application/json");
    expect(JSON.stringify(call.contents)).toContain(Buffer.from([1, 2, 3]).toString("base64"));
  });

  it("rejects a script with the wrong number of scenes", async () => {
    const { ai } = fakeAi({ text: JSON.stringify({ scenes: [1, 2, 3].map(scene) }) });
    await expect(generateScript(ai, config, template, refs)).rejects.toMatchObject({ userMessage: "Kịch bản lỗi, vui lòng lập lại" });
  });

  it("rejects malformed JSON", async () => {
    const { ai } = fakeAi({ text: "{not json" });
    await expect(generateScript(ai, config, template, refs)).rejects.toMatchObject({ userMessage: "Kịch bản lỗi, vui lòng lập lại" });
  });

  it("blanks dialogue when dialogue is off", async () => {
    const { ai } = fakeAi({ text: JSON.stringify({ scenes: [1, 2, 3, 4].map(scene) }) });
    const { scenes } = await generateScript(ai, { ...config, dialogue: false }, template, refs);
    expect(scenes.every((s) => s.dialogue === "")).toBe(true);
  });

  it("reports a blocked prompt as a content refusal", async () => {
    const { ai } = fakeAi({ text: undefined, promptFeedback: { blockReason: "SAFETY" } });
    await expect(generateScript(ai, config, template, refs)).rejects.toMatchObject({ userMessage: "Google từ chối nội dung, hãy sửa ý tưởng hoặc ảnh" });
  });
});

describe("mapGoogleError", () => {
  const KEY = "AIzaSyFAKEKEY0000000000000000000001234";
  it("maps 401 to the key message without leaking the key", () => {
    const err = mapGoogleError(Object.assign(new Error(`bad ${KEY}`), { status: 401 }));
    expect(err.userMessage).toBe("API key không hợp lệ hoặc đã bị thu hồi, vui lòng kiểm tra ở Cài đặt");
    expect(err.message).not.toContain(KEY);
  });
  it("maps 400 mentioning the API key to the key message", () => {
    expect(mapGoogleError(Object.assign(new Error("API key not valid"), { status: 400 })).userMessage).toContain("API key không hợp lệ");
  });
  it("maps 429 to quota", () => {
    expect(mapGoogleError(Object.assign(new Error("x"), { status: 429 })).userMessage).toBe("Hết hạn mức Google, thử lại sau ít phút");
  });
  it("passes through errors that already carry a userMessage", () => {
    const e = Object.assign(new Error("x"), { userMessage: "Y" });
    expect(mapGoogleError(e)).toBe(e);
  });
});

describe("generateScript v2", () => {
  it("returns the global style and a title per scene", async () => {
    const body = { globalStyle: "Ánh sáng ấm", scenes: [1, 2, 3, 4].map((i) => ({ ...scene(i), title: `Tiêu đề ${i}` })) };
    const { ai } = fakeAi({ text: JSON.stringify(body) });
    const out = await generateScript(ai, config, template, refs);
    expect(out.globalStyle).toBe("Ánh sáng ấm");
    expect(out.scenes[0].title).toBe("Tiêu đề 1");
  });
});

describe("generateScript keeps lines inside the clip", () => {
  const long = (n: number) => Array.from({ length: n }, () => "chữ").join(" ");

  it("does not ask to keep a product name the project does not have", async () => {
    const { maxSyllables } = await import("@/lib/project/prompts");
    const { productCtx } = await import("@/lib/project/product");
    const scenes = [1, 2, 3, 4].map((i) => ({ ...scene(i), dialogue: long(maxSyllables(1) + 5) }));
    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({ text: JSON.stringify({ scenes }) })
      .mockResolvedValueOnce({ text: JSON.stringify(["a", "b", "c", "d"]) });
    const ai = { models: { generateContent } } as unknown as GoogleGenAI;
    const cfg = { ...config, productName: "", templateId: "y_tuong", idea: "mèo" };
    await generateScript(ai, cfg, getTemplate("y_tuong")!, [], productCtx(cfg, []));
    const shorten = JSON.stringify(generateContent.mock.calls[1][0].contents);
    expect(shorten).not.toContain("giữ tên sản phẩm");
    expect(JSON.stringify(generateContent.mock.calls[0][0].contents)).not.toMatch(/sản phẩm/i);
  });

  it("asks once to shorten only the lines that are too long, and uses the shorter lines", async () => {
    const { maxSyllables } = await import("@/lib/project/prompts");
    const budget = maxSyllables(1);
    const scenes = [1, 2, 3, 4].map((i) => ({ ...scene(i), dialogue: i % 2 ? long(budget + 5) : "ngắn thôi" }));
    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({ text: JSON.stringify({ scenes }) })
      .mockResolvedValueOnce({ text: JSON.stringify(["gọn một", "gọn ba"]) });
    const ai = { models: { generateContent } } as unknown as GoogleGenAI;

    const out = await generateScript(ai, config, template, refs);
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(generateContent.mock.calls[1][0].contents)).toContain(`tối đa ${budget} âm tiết`);
    expect(out.scenes.map((s) => s.dialogue)).toEqual(["gọn một", "ngắn thôi", "gọn ba", "ngắn thôi"]);
  });

  it("keeps the original lines when shortening fails", async () => {
    const { maxSyllables } = await import("@/lib/project/prompts");
    const line = long(maxSyllables(1) + 5);
    const scenes = [1, 2, 3, 4].map((i) => ({ ...scene(i), dialogue: line }));
    const generateContent = vi.fn().mockResolvedValueOnce({ text: JSON.stringify({ scenes }) }).mockRejectedValueOnce(new Error("boom"));
    const ai = { models: { generateContent } } as unknown as GoogleGenAI;
    const out = await generateScript(ai, config, template, refs);
    expect(out.scenes.every((s) => s.dialogue === line)).toBe(true);
  });

  it("never rewrites a verbatim script", async () => {
    const { maxSyllables } = await import("@/lib/project/prompts");
    const scenes = [1, 2, 3, 4].map((i) => ({ ...scene(i), dialogue: long(maxSyllables(1) + 5) }));
    const { ai, generateContent } = fakeAi({ text: JSON.stringify({ scenes }) });
    await generateScript(ai, { ...config, speechMode: "nguyen_van", verbatimScript: "Câu một. Câu hai." }, template, refs);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("makes no extra call when every line fits", async () => {
    const { ai, generateContent } = fakeAi({ text: JSON.stringify({ scenes: [1, 2, 3, 4].map(scene) }) });
    await generateScript(ai, config, template, refs);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });
});
