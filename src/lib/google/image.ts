import type { GenerateContentResponse, GoogleGenAI } from "@google/genai";
import { env } from "@/lib/env";
import type { ProjectConfig } from "@/lib/project/options";
import { buildImagePrompt } from "@/lib/project/prompts";
import type { ProductCtx } from "@/lib/project/product";
import { MSG, UserError, mapGoogleError } from "@/lib/google/errors";
import { parseModelList, withModelFallback } from "@/lib/google/fallback";
import type { ScriptScene } from "@/lib/google/script";

const BLOCK_REASONS = new Set(["SAFETY", "IMAGE_SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_PROHIBITED_CONTENT", "IMAGE_RECITATION"]);

export const NO_IMAGE = "Không tạo được ảnh, vui lòng thử lại";

/** The photos and prompt for one scene still (shared by Google and the OpenRouter fallback). */
export function sceneImageInput(
  refs: { character: Buffer[]; product: Buffer[] },
  scene: ScriptScene & { hasProduct?: boolean },
  config: ProjectConfig,
  globalStyle = "",
  product?: ProductCtx,
): { photos: Buffer[]; prompt: string } {
  return {
    photos: scene.hasProduct === false ? refs.character : [...refs.character, ...refs.product],
    prompt: buildImagePrompt(scene, config, globalStyle, product),
  };
}

/** Generates one scene still from the character + product reference images. Returns the image bytes. */
export async function generateSceneImage(
  ai: GoogleGenAI,
  refs: { character: Buffer[]; product: Buffer[] },
  scene: ScriptScene & { hasProduct?: boolean },
  config: ProjectConfig,
  globalStyle = "",
  product?: ProductCtx,
): Promise<Buffer> {
  const { photos, prompt } = sceneImageInput(refs, scene, config, globalStyle, product);
  let res;
  try {
    res = await withModelFallback(parseModelList(env.GEMINI_IMAGE_MODEL), (model) => ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            ...photos.map((b) => ({ inlineData: { mimeType: "image/jpeg", data: b.toString("base64") } })),
            { text: prompt },
          ],
        },
      ],
      config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: config.aspectRatio } },
    }));
  } catch (err) {
    throw mapGoogleError(err);
  }

  return imageFromResponse(res);
}

/** The image bytes of an image-model answer, or the matching Vietnamese error (blocked / no image). */
export function imageFromResponse(res: GenerateContentResponse): Buffer {
  if (res.promptFeedback?.blockReason) throw new UserError(MSG.blockedScene);
  const candidate = res.candidates?.[0];
  const image = candidate?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
  if (image) return Buffer.from(image, "base64");
  if (candidate?.finishReason && BLOCK_REASONS.has(String(candidate.finishReason))) throw new UserError(MSG.blockedScene);
  throw new UserError(NO_IMAGE);
}
