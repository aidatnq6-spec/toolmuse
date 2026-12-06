import { env } from "@/lib/env";
import { MSG, UserError } from "@/lib/google/errors";
import { NO_IMAGE } from "@/lib/google/image";
import { OR_MSG, mapOpenRouterError } from "@/lib/openrouter/video";

const URL = "https://openrouter.ai/api/v1/chat/completions";

type Answer = {
  choices?: { finish_reason?: string; native_finish_reason?: string; message?: { images?: { image_url?: { url?: string } }[] } }[];
};

/**
 * One image through OpenRouter's Chat Completions (image output). Reference photos go first, then the prompt.
 * Errors are mapped to Vietnamese messages; the raw provider text and the key are never shown.
 */
export async function generateImageOpenRouter(
  apiKey: string,
  refs: Buffer[],
  prompt: string,
  aspect: string,
  opts: { model?: string; fetchImpl?: typeof fetch } = {},
): Promise<Buffer> {
  const { model = env.OPENROUTER_IMAGE_MODEL, fetchImpl = fetch } = opts;
  const call = async (url: string, init?: RequestInit) => {
    try {
      return await fetchImpl(url, init);
    } catch {
      throw new UserError(OR_MSG.network);
    }
  };

  const res = await call(URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      modalities: ["image", "text"],
      image_config: { aspect_ratio: aspect },
      messages: [
        {
          role: "user",
          content: [
            ...refs.map((b) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${b.toString("base64")}` } })),
            { type: "text", text: prompt },
          ],
        },
      ],
    }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw mapOpenRouterError(res.status, String(body.error?.message ?? ""));
  }

  const choice = ((await res.json().catch(() => ({}))) as Answer).choices?.[0];
  const url = choice?.message?.images?.find((i) => i.image_url?.url)?.image_url?.url;
  if (!url) {
    const reason = `${choice?.finish_reason ?? ""} ${choice?.native_finish_reason ?? ""}`;
    throw new UserError(/content_filter|safety|prohibit|block/i.test(reason) ? MSG.blockedScene : NO_IMAGE);
  }
  const data = /^data:[^;]+;base64,([\s\S]*)$/.exec(url);
  if (data) return Buffer.from(data[1], "base64");
  const file = await call(url);
  if (!file.ok) throw new UserError(NO_IMAGE);
  return Buffer.from(await file.arrayBuffer());
}
