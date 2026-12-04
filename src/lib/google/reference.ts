import { MediaResolution, type GoogleGenAI, type Part } from "@google/genai";
import { env } from "@/lib/env";
import { UserError, mapGoogleError } from "@/lib/google/errors";
import { parseModelList, withModelFallback } from "@/lib/google/fallback";

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);
const MAX_NOTES = 5000;

/** Any YouTube video link → the plain watch URL Gemini accepts; null for anything else. */
export function youtubeUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!YOUTUBE_HOSTS.has(url.hostname)) return null;
  const id = url.hostname === "youtu.be" ? url.pathname.slice(1) : (url.searchParams.get("v") ?? /^\/shorts\/([^/]+)/.exec(url.pathname)?.[1] ?? "");
  return /^[\w-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}

const PROMPT = [
  "Phân tích video này để học CÁCH LÀM, không học nội dung. Viết tiếng Việt, ngắn gọn, theo các mục:",
  "1. Mở đầu 3 giây đầu: giữ người xem bằng cách nào.",
  "2. Bố cục: từng phần làm gì, dài khoảng bao nhiêu giây.",
  "3. Nhịp dựng, góc máy, ánh sáng, màu sắc.",
  "4. Giọng điệu và kiểu câu.",
  "5. Cách kết.",
  "Không chép lại lời thoại, không nêu tên người, tên kênh hay thương hiệu.",
].join("\n");

/** Studies someone else's video and returns notes on how it is built (not what it says). */
export async function analyzeReference(ai: GoogleGenAI, source: { youtube: string } | { video: Buffer }): Promise<string> {
  const media: Part =
    "youtube" in source ? { fileData: { fileUri: source.youtube } } : { inlineData: { mimeType: "video/mp4", data: source.video.toString("base64") } };
  let res;
  try {
    res = await withModelFallback(parseModelList(env.GEMINI_TEXT_MODEL), (model) =>
      ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [media, { text: PROMPT }] }],
        // Watching a video takes longer than the client's default 60 s; low resolution keeps long ones affordable.
        config: { mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW, httpOptions: { timeout: 180_000 } },
      }),
    );
  } catch (err) {
    throw mapGoogleError(err);
  }
  const notes = res.text?.trim();
  if (!notes) throw new UserError("Google không phân tích được video mẫu này, hãy thử video khác");
  return notes.slice(0, MAX_NOTES);
}
