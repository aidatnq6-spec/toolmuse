import { describe, it, expect, vi } from "vitest";
import { generateSceneVideoOpenRouter, OPENROUTER_VIDEO_MODELS } from "@/lib/openrouter/video";
import { ProjectConfigSchema } from "@/lib/project/options";
import { validConfig } from "../helpers/fixtures";

const config = ProjectConfigSchema.parse(validConfig);
const scene = { description: "Cô gái cầm con dê nỉ", camera: "trung cảnh", action: "giơ sản phẩm", dialogue: "Mấy bà ơi xem nè!" };
const image = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const mp4 = Buffer.from("fake-mp4");
const fast = { pollMs: 5, timeoutMs: 500 };

type Call = { url: string; init?: RequestInit };
function fakeFetch(steps: ((c: Call) => Response)[]) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const c = { url: String(url), init };
    calls.push(c);
    const step = steps[Math.min(calls.length - 1, steps.length - 1)];
    return step(c);
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}
const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const video = () => () => new Response(new Uint8Array(mp4), { status: 200, headers: { "content-type": "video/mp4" } });

describe("OpenRouter video models", () => {
  it("offers Veo 3.1 Lite for portrait video", () => {
    expect(OPENROUTER_VIDEO_MODELS[0]).toMatchObject({ id: "google/veo-3.1-lite" });
  });
});

describe("generateSceneVideoOpenRouter", () => {
  it("submits an image-to-video job, polls until completed and downloads the clip with the key", async () => {
    const { fetch, calls } = fakeFetch([
      json(202, { id: "job1", polling_url: "/api/v1/videos/job1", status: "pending" }),
      json(200, { id: "job1", status: "in_progress" }),
      json(200, { id: "job1", status: "completed", unsigned_urls: ["https://openrouter.ai/api/v1/videos/job1/content?index=0"] }),
      video(),
    ]);
    const out = await generateSceneVideoOpenRouter("or-key", image, scene, config, { ...fast, fetchImpl: fetch });
    expect(out.equals(mp4)).toBe(true);

    expect(calls[0].url).toBe("https://openrouter.ai/api/v1/videos");
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe("Bearer or-key");
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body).toMatchObject({ model: "google/veo-3.1-lite", duration: 8, resolution: "720p", aspect_ratio: "9:16", generate_audio: true });
    expect(body.frame_images[0]).toEqual({ type: "image_url", image_url: { url: `data:image/png;base64,${image.toString("base64")}` }, frame_type: "first_frame" });
    expect(body.prompt).toContain("Mấy bà ơi xem nè!");
    expect(calls[1].url).toBe("https://openrouter.ai/api/v1/videos/job1");
    expect((calls[3].init?.headers as Record<string, string>).Authorization).toBe("Bearer or-key");
  });

  it("asks for 16:9 and no audio when the project is landscape without dialogue", async () => {
    const { fetch, calls } = fakeFetch([
      json(202, { id: "j", polling_url: "https://openrouter.ai/api/v1/videos/j", status: "pending" }),
      json(200, { id: "j", status: "completed", unsigned_urls: ["https://openrouter.ai/api/v1/videos/j/content?index=0"] }),
      video(),
    ]);
    await generateSceneVideoOpenRouter("k", image, { ...scene, dialogue: "" }, { ...config, aspectRatio: "16:9", dialogue: false }, { ...fast, fetchImpl: fetch });
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({ aspect_ratio: "16:9", generate_audio: false });
  });

  it("maps 402 to an OpenRouter top-up message", async () => {
    const { fetch } = fakeFetch([json(402, { error: { code: 402, message: "Insufficient credits" } })]);
    await expect(generateSceneVideoOpenRouter("k", image, scene, config, { ...fast, fetchImpl: fetch })).rejects.toMatchObject({
      userMessage: "Tài khoản OpenRouter hết tiền, hãy nạp thêm tại openrouter.ai",
    });
  });

  it("maps 401 to an invalid OpenRouter key message", async () => {
    const { fetch } = fakeFetch([json(401, { error: { code: 401, message: "No auth" } })]);
    await expect(generateSceneVideoOpenRouter("k", image, scene, config, { ...fast, fetchImpl: fetch })).rejects.toMatchObject({
      userMessage: "API key OpenRouter không hợp lệ, vui lòng kiểm tra ở Cài đặt",
    });
  });

  it("reports content moderation (403 at submit or a failed job) as a content refusal", async () => {
    const refused = "Google từ chối nội dung cảnh này, hãy sửa mô tả";
    const a = fakeFetch([json(403, { error: { code: 403, message: "Prompt flagged by moderation" } })]);
    await expect(generateSceneVideoOpenRouter("k", image, scene, config, { ...fast, fetchImpl: a.fetch })).rejects.toMatchObject({ userMessage: refused });
    const b = fakeFetch([
      json(202, { id: "j", polling_url: "/api/v1/videos/j", status: "pending" }),
      json(200, { id: "j", status: "failed", error: "Generated video rejected by content moderation." }),
    ]);
    await expect(generateSceneVideoOpenRouter("k", image, scene, config, { ...fast, fetchImpl: b.fetch })).rejects.toMatchObject({ userMessage: refused });
  });

  it("gives up when the job never finishes", async () => {
    const { fetch } = fakeFetch([json(202, { id: "j", polling_url: "/api/v1/videos/j", status: "pending" }), json(200, { id: "j", status: "in_progress" })]);
    await expect(generateSceneVideoOpenRouter("k", image, scene, config, { pollMs: 5, timeoutMs: 60, fetchImpl: fetch })).rejects.toMatchObject({
      userMessage: "Tạo video quá lâu, vui lòng thử lại",
    });
  });
});
