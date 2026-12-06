import { env } from "@/lib/env";
import type { ProjectConfig } from "@/lib/project/options";
import { buildVideoPrompt } from "@/lib/project/prompts";
import type { ProductCtx } from "@/lib/project/product";
import { MSG, UserError } from "@/lib/google/errors";
import { VIDEO_FAILED, VIDEO_TIMEOUT } from "@/lib/google/video";
import type { ScriptScene } from "@/lib/google/script";

const BASE = "https://openrouter.ai";

/** Video models on OpenRouter that can do portrait 9:16 image-to-video (mischief-1 is 16:9-only, so it is left out). */
export const OPENROUTER_VIDEO_MODELS = [
  { id: "google/veo-3.1-lite", label: "Veo 3.1 Lite", durations: [4, 6, 8], usdPerSecond: 0.05 },
] as const;

export const OR_MSG = {
  invalidKey: "API key OpenRouter không hợp lệ, vui lòng kiểm tra ở Cài đặt",
  noCredit: "Tài khoản OpenRouter hết tiền, hãy nạp thêm tại openrouter.ai",
  noKey: "Bạn chưa nhập API key OpenRouter",
  busy: "OpenRouter đang quá tải, vui lòng thử lại sau ít phút",
  network: "Không kết nối được OpenRouter, vui lòng thử lại",
  noModel: "Mô hình OpenRouter này không dùng được với tài khoản của bạn",
  badRequest: "OpenRouter không nhận yêu cầu này, vui lòng thử lại",
} as const;

export type OpenRouterOpts = {
  model?: string;
  globalStyle?: string;
  product?: ProductCtx;
  pollMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

type Job = { id?: string; polling_url?: string; status?: string; error?: string; unsigned_urls?: string[]; urls?: string[] };

const isModeration = (text: string) => /moderat|flagged|safety|policy|blocked/i.test(text);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const absolute = (url: string) => (url.startsWith("http") ? url : `${BASE}${url}`);

/** OpenRouter error → user-facing Vietnamese error. Never includes the key or raw provider text. */
export function mapOpenRouterError(status: number, message: string): UserError {
  if (status === 401) return new UserError(OR_MSG.invalidKey);
  if (status === 402) return new UserError(OR_MSG.noCredit);
  if (status === 403) return new UserError(isModeration(message) ? MSG.blockedScene : OR_MSG.noCredit);
  if (status === 429 || status >= 500) return new UserError(OR_MSG.busy);
  if (status === 404) return new UserError(OR_MSG.noModel);
  return new UserError(OR_MSG.badRequest);
}

/** Closest duration the model allows to the project's scene length. */
function pickDuration(model: string): number {
  const allowed = OPENROUTER_VIDEO_MODELS.find((m) => m.id === model)?.durations ?? [8];
  return [...allowed].sort((a, b) => Math.abs(a - env.SCENE_SECONDS) - Math.abs(b - env.SCENE_SECONDS))[0];
}

/**
 * Image-to-video through OpenRouter's video API: submit (202), poll the job, then download the MP4
 * with the same Bearer key. Times out after `timeoutMs` (default 15 min).
 */
export async function generateSceneVideoOpenRouter(
  apiKey: string,
  image: Buffer,
  scene: ScriptScene,
  config: ProjectConfig,
  opts: OpenRouterOpts = {},
): Promise<Buffer> {
  const { model = OPENROUTER_VIDEO_MODELS[0].id, globalStyle = "", pollMs = 10_000, timeoutMs = 900_000, fetchImpl = fetch } = opts;
  const deadline = Date.now() + timeoutMs;
  const headers = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };

  const call = async (url: string, init?: RequestInit): Promise<Response> => {
    try {
      return await fetchImpl(url, init);
    } catch {
      throw new UserError(OR_MSG.network);
    }
  };
  const fail = async (res: Response) => {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    return mapOpenRouterError(res.status, String(body.error?.message ?? ""));
  };

  const submit = await call(`${BASE}/api/v1/videos`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      prompt: buildVideoPrompt(scene, config, env.AUDIO_MODE, globalStyle, opts.product),
      frame_images: [{ type: "image_url", image_url: { url: `data:image/png;base64,${image.toString("base64")}` }, frame_type: "first_frame" }],
      duration: pickDuration(model),
      resolution: "720p",
      aspect_ratio: config.aspectRatio,
      generate_audio: env.AUDIO_MODE === "veo" && config.dialogue && !!scene.dialogue,
    }),
  });
  if (!submit.ok) throw await fail(submit);
  let job = (await submit.json()) as Job;
  const pollUrl = absolute(job.polling_url ?? `/api/v1/videos/${job.id}`);

  while (job.status !== "completed") {
    if (job.status === "failed" || job.status === "cancelled" || job.status === "expired") {
      throw new UserError(isModeration(String(job.error ?? "")) ? MSG.blockedScene : VIDEO_FAILED);
    }
    if (Date.now() >= deadline) throw new UserError(VIDEO_TIMEOUT);
    await sleep(pollMs);
    const res = await call(pollUrl, { headers });
    if (res.status === 429) continue;
    if (!res.ok) throw await fail(res);
    job = (await res.json()) as Job;
  }

  const url = job.unsigned_urls?.[0] ?? job.urls?.[0];
  if (!url) throw new UserError(VIDEO_FAILED);
  const file = await call(absolute(url), { headers: { Authorization: `Bearer ${apiKey}` }, redirect: "follow" });
  if (!file.ok) throw await fail(file);
  return Buffer.from(await file.arrayBuffer());
}
