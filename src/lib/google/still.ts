import type { GoogleGenAI } from "@google/genai";
import { env } from "@/lib/env";
import { mapGoogleError } from "@/lib/google/errors";
import { parseModelList, withModelFallback } from "@/lib/google/fallback";
import { imageFromResponse } from "@/lib/google/image";
import type { ImageAspect } from "@/lib/images/purposes";

/** One "Tạo Ảnh" image: reference photos (may be none) + prompt → image bytes at the asked aspect, no text. */
export async function generateStillImage(ai: GoogleGenAI, refs: Buffer[], prompt: string, aspect: ImageAspect): Promise<Buffer> {
  let res;
  try {
    res = await withModelFallback(parseModelList(env.GEMINI_IMAGE_MODEL), (model) =>
      ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [...refs.map((b) => ({ inlineData: { mimeType: "image/jpeg", data: b.toString("base64") } })), { text: prompt }],
          },
        ],
        config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: aspect } },
      }),
    );
  } catch (err) {
    throw mapGoogleError(err);
  }
  return imageFromResponse(res);
}
