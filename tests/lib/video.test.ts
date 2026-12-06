import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { generateSceneVideo, filesDownloadUrl } from "@/lib/google/video";
import { canFallBack } from "@/lib/openrouter/fallback";
import { buildVideoPrompt } from "@/lib/project/prompts";
import { ProjectConfigSchema } from "@/lib/project/options";
import { validConfig } from "../helpers/fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the request body is checked field by field below
type Loose = Record<string, any>;

const config = ProjectConfigSchema.parse(validConfig);
const scene = { description: "Cô gái cầm con dê", camera: "trung cảnh", action: "giơ sản phẩm", dialogue: "Mấy bạn ơi xem nè" };
const image = Buffer.from([1, 2, 3]);
const mp4 = Buffer.from("fake-mp4-bytes");
const fast = { pollMs: 5, timeoutMs: 200 };

function fakeAi(result: unknown | Error, fileStates: string[] = []) {
  const create = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  const get = vi.fn();
  for (const state of fileStates) get.mockResolvedValueOnce({ state });
  get.mockResolvedValue({ state: "PROCESSING" });
  return { ai: { interactions: { create }, files: { get } } as unknown as GoogleGenAI, create, get };
}

describe("buildVideoPrompt", () => {
  it("includes the dialogue and the voice when the model speaks", () => {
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

describe("generateSceneVideo (Gemini Omni, Interactions API)", () => {
  it("sends image + prompt as a 9:16 8-second 720p video request and returns inline bytes", async () => {
    const { ai, create } = fakeAi({ id: "v1", status: "completed", output_video: { data: mp4.toString("base64"), mime_type: "video/mp4" } });
    const out = await generateSceneVideo(ai, "key", image, scene, config, fast);
    expect(out.equals(mp4)).toBe(true);
    const [params, options] = create.mock.calls[0] as unknown as [Loose, Loose];
    expect(params.model).toBe("test-video");
    expect(params.input[0]).toEqual({ type: "image", data: image.toString("base64"), mime_type: "image/png" });
    expect(params.input[1].type).toBe("text");
    expect(params.input[1].text).toContain("Mấy bạn ơi xem nè");
    expect(params.response_format).toEqual({ type: "video", aspect_ratio: "9:16", duration: "8s", resolution: "720p" });
    expect(options.timeout_ms).toBe(200);
  });

  it("downloads a URI-delivered video with the user's key once the file is ACTIVE", async () => {
    const fetchBytes = vi.fn(async () => mp4);
    const { ai, get } = fakeAi(
      { id: "v1", status: "completed", output_video: { uri: "https://generativelanguage.googleapis.com/v1beta/files/abc123", mime_type: "video/mp4" } },
      ["PROCESSING", "ACTIVE"],
    );
    const out = await generateSceneVideo(ai, "the-key", image, scene, config, { ...fast, fetchBytes });
    expect(out.equals(mp4)).toBe(true);
    expect(get).toHaveBeenCalledWith({ name: "files/abc123" });
    expect(fetchBytes).toHaveBeenCalledWith(filesDownloadUrl("abc123"), "the-key");
    expect(filesDownloadUrl("abc123")).toBe("https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media");
  });

  it("a failed download of a finished clip is a failed video, never a quota/key error that would bill a second clip", async () => {
    for (const status of [429, 403, 404]) {
      const fetchBytes = vi.fn(async () => Promise.reject(Object.assign(new Error("x"), { status })));
      const { ai } = fakeAi({ id: "v1", status: "completed", output_video: { uri: "https://x/v1beta/files/abc" } }, ["ACTIVE"]);
      const err = await generateSceneVideo(ai, "k", image, scene, config, { ...fast, fetchBytes }).catch((e) => e);
      expect(err.userMessage).toBe("Không tạo được video, vui lòng thử lại");
      expect(canFallBack(err)).toBe(false);
    }
  });

  it("gives up with a clear message when a URI file never becomes ACTIVE", async () => {
    const { ai } = fakeAi({ id: "v1", status: "completed", output_video: { uri: "https://x/v1beta/files/zz9" } });
    await expect(generateSceneVideo(ai, "k", image, scene, config, { pollMs: 5, timeoutMs: 60 })).rejects.toMatchObject({
      userMessage: "Tạo video quá lâu, vui lòng thử lại",
    });
  });

  it("reports a safety refusal as a content refusal", async () => {
    const { ai } = fakeAi({ id: "v1", status: "failed", errors: [{ code: "SAFETY", message: "Blocked by safety filters" }] });
    await expect(generateSceneVideo(ai, "k", image, scene, config, fast)).rejects.toMatchObject({
      userMessage: "Google từ chối nội dung cảnh này, hãy sửa mô tả",
    });
  });

  it("reports any other result without video as a failed video", async () => {
    const { ai } = fakeAi({ id: "v1", status: "failed", errors: [{ code: "INTERNAL", message: "internal error" }] });
    await expect(generateSceneVideo(ai, "k", image, scene, config, fast)).rejects.toMatchObject({
      userMessage: "Không tạo được video, vui lòng thử lại",
    });
  });

  it("maps a 402 (prepaid credits used up) to a clear billing message", async () => {
    const { ai } = fakeAi(Object.assign(new Error("Your prepayment credits are depleted"), { status: 402 }));
    await expect(generateSceneVideo(ai, "k", image, scene, config, fast)).rejects.toMatchObject({
      userMessage: "Tài khoản Google hết tiền trả trước, hãy nạp thêm trong AI Studio",
    });
  });
});

describe("generateSceneVideo v2", () => {
  it("requests 16:9 for landscape projects", async () => {
    const { ai, create } = fakeAi({ id: "v1", status: "completed", output_video: { data: mp4.toString("base64") } });
    await generateSceneVideo(ai, "key", image, scene, { ...config, aspectRatio: "16:9" }, fast);
    expect((create.mock.calls[0] as unknown as [Loose])[0].response_format.aspect_ratio).toBe("16:9");
  });
});
