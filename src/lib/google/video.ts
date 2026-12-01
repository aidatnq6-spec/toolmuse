import type { GenerateVideosOperation, GoogleGenAI } from "@google/genai";
import { env } from "@/lib/env";
import type { ProjectConfig } from "@/lib/project/options";
import { buildVideoPrompt } from "@/lib/project/prompts";
import { MSG, UserError, mapGoogleError } from "@/lib/google/errors";
import type { ScriptScene } from "@/lib/google/script";

export const VIDEO_TIMEOUT = "Tạo video quá lâu, vui lòng thử lại";
export const VIDEO_FAILED = "Không tạo được video, vui lòng thử lại";
const MAX_POLL_ERRORS = 3;

export type VideoOpts = {
  pollMs?: number;
  timeoutMs?: number;
  fetchBytes?: (uri: string, apiKey: string) => Promise<Buffer>;
};

/** Downloads a generated file from the Gemini API using the caller's key (header, never in the URL). */
async function defaultFetchBytes(uri: string, apiKey: string): Promise<Buffer> {
  const res = await fetch(uri, { headers: { "x-goog-api-key": apiKey }, redirect: "follow" });
  if (!res.ok) throw Object.assign(new Error(`download failed ${res.status}`), { status: res.status });
  return Buffer.from(await res.arrayBuffer());
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Animates an approved scene image with Veo. Polls until done, times out after `timeoutMs` (default 15 min). */
export async function generateSceneVideo(
  ai: GoogleGenAI,
  apiKey: string,
  image: Buffer,
  scene: ScriptScene,
  config: ProjectConfig,
  opts: VideoOpts = {},
): Promise<Buffer> {
  const { pollMs = 10_000, timeoutMs = 900_000, fetchBytes = defaultFetchBytes } = opts;
  const deadline = Date.now() + timeoutMs;

  let op: GenerateVideosOperation;
  try {
    op = await ai.models.generateVideos({
      model: env.VEO_MODEL,
      prompt: buildVideoPrompt(scene, config, env.AUDIO_MODE),
      image: { imageBytes: image.toString("base64"), mimeType: "image/png" },
      config: { numberOfVideos: 1, aspectRatio: "9:16", durationSeconds: env.SCENE_SECONDS },
    });
  } catch (err) {
    throw mapGoogleError(err);
  }

  let pollErrors = 0;
  while (!op.done) {
    if (Date.now() >= deadline) throw new UserError(VIDEO_TIMEOUT);
    await sleep(pollMs);
    try {
      op = await ai.operations.getVideosOperation({ operation: op });
      pollErrors = 0;
    } catch (err) {
      if (++pollErrors >= MAX_POLL_ERRORS) throw mapGoogleError(err);
    }
  }

  if (op.error) {
    const text = JSON.stringify(op.error);
    throw new UserError(/safety|responsible ai|rai|policy|blocked/i.test(text) ? MSG.blockedScene : VIDEO_FAILED);
  }
  const video = op.response?.generatedVideos?.[0]?.video;
  if (!video) throw new UserError((op.response?.raiMediaFilteredCount ?? 0) > 0 ? MSG.blockedScene : VIDEO_FAILED);
  if (video.videoBytes) return Buffer.from(video.videoBytes, "base64");
  if (video.uri) {
    try {
      return await fetchBytes(video.uri, apiKey);
    } catch (err) {
      throw mapGoogleError(err);
    }
  }
  throw new UserError(VIDEO_FAILED);
}
