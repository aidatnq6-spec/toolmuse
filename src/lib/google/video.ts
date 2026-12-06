import type { GoogleGenAI } from "@google/genai";
import { env } from "@/lib/env";
import type { ProjectConfig } from "@/lib/project/options";
import { buildVideoPrompt } from "@/lib/project/prompts";
import type { ProductCtx } from "@/lib/project/product";
import { MSG, UserError, mapGoogleError } from "@/lib/google/errors";
import { parseModelList, withModelFallback } from "@/lib/google/fallback";
import type { ScriptScene } from "@/lib/google/script";

export const VIDEO_TIMEOUT = "Tạo video quá lâu, vui lòng thử lại";
export const VIDEO_FAILED = "Không tạo được video, vui lòng thử lại";

export type VideoOpts = {
  /** Poll interval while a URI-delivered file is still processing. */
  pollMs?: number;
  /** Whole-scene budget (generation + file processing). Default 15 min. */
  timeoutMs?: number;
  fetchBytes?: (url: string, apiKey: string) => Promise<Buffer>;
  globalStyle?: string;
  product?: ProductCtx;
};

export const filesDownloadUrl = (fileId: string) =>
  `https://generativelanguage.googleapis.com/v1beta/files/${fileId}:download?alt=media`;

/** Downloads a Gemini API file with the caller's key (header, never in the URL). */
async function defaultFetchBytes(url: string, apiKey: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { "x-goog-api-key": apiKey }, redirect: "follow" });
  if (!res.ok) throw Object.assign(new Error(`download failed ${res.status}`), { status: res.status });
  return Buffer.from(await res.arrayBuffer());
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isRefusal = (text: string) => /safety|blocked|policy|prohibited|responsible ai|\brai\b/i.test(text);

type OmniResult = {
  status?: string;
  errors?: { code?: string; message?: string }[];
  output_video?: { data?: string; uri?: string; mime_type?: string };
};

/**
 * Animates an approved scene image with Gemini Omni Flash (Interactions API, image-to-video).
 * Veo's generateVideos flow was shut down on the Gemini API on 2026-10-22.
 * Omni answers synchronously with the video inline; large outputs may come back as a file URI to poll and download.
 */
export async function generateSceneVideo(
  ai: GoogleGenAI,
  apiKey: string,
  image: Buffer,
  scene: ScriptScene,
  config: ProjectConfig,
  opts: VideoOpts = {},
): Promise<Buffer> {
  const { pollMs = 5_000, timeoutMs = 900_000, fetchBytes = defaultFetchBytes } = opts;
  const deadline = Date.now() + timeoutMs;

  let result: OmniResult;
  try {
    result = (await withModelFallback(parseModelList(env.VIDEO_MODEL), (model) =>
      ai.interactions.create(
        {
          model,
          input: [
            { type: "image", data: image.toString("base64"), mime_type: "image/png" },
            { type: "text", text: buildVideoPrompt(scene, config, env.AUDIO_MODE, opts.globalStyle, opts.product) },
          ],
          response_format: { type: "video", aspect_ratio: config.aspectRatio, duration: `${env.SCENE_SECONDS}s`, resolution: "720p" },
        } as never,
        { timeout_ms: timeoutMs },
      ),
    )) as OmniResult;
  } catch (err) {
    throw mapGoogleError(err);
  }

  const video = result.output_video;
  if (video?.data) return Buffer.from(video.data, "base64");

  if (video?.uri) {
    const fileId = video.uri.match(/files\/([A-Za-z0-9_-]+)/)?.[1];
    if (!fileId) throw new UserError(VIDEO_FAILED);
    for (;;) {
      const file = (await ai.files.get({ name: `files/${fileId}` }).catch(() => null)) as { state?: string } | null;
      if (file?.state === "ACTIVE") break;
      if (file?.state === "FAILED") throw new UserError(VIDEO_FAILED);
      if (Date.now() >= deadline) throw new UserError(VIDEO_TIMEOUT);
      await sleep(pollMs);
    }
    try {
      return await fetchBytes(filesDownloadUrl(fileId), apiKey);
    } catch (err) {
      // The clip is already made (and billed): never report this as quota/key/model, which would
      // make the OpenRouter fallback pay for a second clip.
      throw new UserError(VIDEO_FAILED, err);
    }
  }

  const errorText = JSON.stringify(result.errors ?? []);
  throw new UserError(isRefusal(errorText) ? MSG.blockedScene : VIDEO_FAILED);
}
