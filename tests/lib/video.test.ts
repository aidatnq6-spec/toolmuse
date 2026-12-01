import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { generateSceneVideo } from "@/lib/google/video";
import { buildVideoPrompt } from "@/lib/project/prompts";
import { ProjectConfigSchema } from "@/lib/project/options";
import { validConfig } from "../helpers/fixtures";

const config = ProjectConfigSchema.parse(validConfig);
const scene = { description: "Cô gái cầm con dê", camera: "trung cảnh", action: "giơ sản phẩm", dialogue: "Mấy bạn ơi xem nè" };
const image = Buffer.from([1, 2, 3]);
const mp4 = Buffer.from("fake-mp4-bytes");
const fast = { pollMs: 5, timeoutMs: 1000 };

function fakeAi(polls: unknown[]) {
  const generateVideos = vi.fn().mockResolvedValue({ name: "op/1", done: false });
  const getVideosOperation = vi.fn();
  for (const p of polls) {
    if (p instanceof Error) getVideosOperation.mockRejectedValueOnce(p);
    else getVideosOperation.mockResolvedValueOnce(p);
  }
  getVideosOperation.mockResolvedValue({ name: "op/1", done: false });
  return { ai: { models: { generateVideos }, operations: { getVideosOperation } } as unknown as GoogleGenAI, generateVideos, getVideosOperation };
}

const doneWith = (response: unknown) => ({ name: "op/1", done: true, response });
const pending = { name: "op/1", done: false };
const fetchBytes = vi.fn(async () => mp4);

describe("buildVideoPrompt", () => {
  it("includes the dialogue and the voice when Veo speaks", () => {
    const p = buildVideoPrompt(scene, config, "veo");
    expect(p).toContain("Mấy bạn ơi xem nè");
    expect(p).toContain("giọng nữ giọng miền Nam (Sài Gòn)");
  });
  it("asks for no speech when TTS is used", () => {
    const p = buildVideoPrompt(scene, config, "tts");
    expect(p).not.toContain("Mấy bạn ơi xem nè");
    expect(p).toContain("Không có lời nói");
  });
});

describe("generateSceneVideo", () => {
  it("returns the video once the operation finishes on the 3rd poll", async () => {
    const { ai, generateVideos, getVideosOperation } = fakeAi([pending, pending, doneWith({ generatedVideos: [{ video: { videoBytes: mp4.toString("base64") } }] })]);
    const out = await generateSceneVideo(ai, "key", image, scene, config, fast);
    expect(out.equals(mp4)).toBe(true);
    expect(getVideosOperation).toHaveBeenCalledTimes(3);
    const call = generateVideos.mock.calls[0][0];
    expect(call.image.imageBytes).toBe(image.toString("base64"));
    expect(call.config.aspectRatio).toBe("9:16");
  });

  it("downloads from the uri with the user's key when bytes are not inline", async () => {
    const { ai } = fakeAi([doneWith({ generatedVideos: [{ video: { uri: "https://g/v.mp4" } }] })]);
    const out = await generateSceneVideo(ai, "the-key", image, scene, config, { ...fast, fetchBytes });
    expect(out.equals(mp4)).toBe(true);
    expect(fetchBytes).toHaveBeenCalledWith("https://g/v.mp4", "the-key");
  });

  it("gives up with a clear message when the operation never finishes", async () => {
    const { ai } = fakeAi([]);
    await expect(generateSceneVideo(ai, "k", image, scene, config, { pollMs: 5, timeoutMs: 60 })).rejects.toMatchObject({
      userMessage: "Tạo video quá lâu, vui lòng thử lại",
    });
  });

  it("fails (does not hang) after 3 consecutive poll errors", async () => {
    const net = () => new Error("fetch failed");
    const { ai } = fakeAi([net(), net(), net()]);
    await expect(generateSceneVideo(ai, "k", image, scene, config, fast)).rejects.toMatchObject({
      userMessage: "Không kết nối được Google, vui lòng thử lại",
    });
  });

  it("survives 2 poll errors then succeeds", async () => {
    const { ai } = fakeAi([new Error("x"), new Error("y"), doneWith({ generatedVideos: [{ video: { videoBytes: mp4.toString("base64") } }] })]);
    expect((await generateSceneVideo(ai, "k", image, scene, config, fast)).equals(mp4)).toBe(true);
  });

  it("reports filtered videos as a content refusal", async () => {
    const { ai } = fakeAi([doneWith({ generatedVideos: [], raiMediaFilteredCount: 1 })]);
    await expect(generateSceneVideo(ai, "k", image, scene, config, fast)).rejects.toMatchObject({
      userMessage: "Google từ chối nội dung cảnh này, hãy sửa mô tả",
    });
  });

  it("reports an operation error as a failed video", async () => {
    const { ai } = fakeAi([{ name: "op/1", done: true, error: { code: 13, message: "internal" } }]);
    await expect(generateSceneVideo(ai, "k", image, scene, config, fast)).rejects.toMatchObject({
      userMessage: "Không tạo được video, vui lòng thử lại",
    });
  });
});
