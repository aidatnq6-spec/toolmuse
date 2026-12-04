import { Type, type GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { ProjectConfigSchema, type ProjectConfig } from "@/lib/project/options";
import { UserError, mapGoogleError } from "@/lib/google/errors";
import { parseModelList, withModelFallback } from "@/lib/google/fallback";
import { dateContext, upcomingTetYear, vnYear } from "@/lib/project/dates";
import { offlineCaption } from "@/lib/project/offline";
import type { ScriptScene } from "@/lib/google/script";
import { legacyCtx, productCtx, productLabel, promptMode, type ProductCtx } from "@/lib/project/product";

export { upcomingTetYear };

export const CAPTION_FAILED = "Không tạo được caption, vui lòng thử lại";
const MAX_CAPTION = 300;
const MAX_TAGS = 10;

export function normalizeHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const body = raw.replace(/#/g, "").replace(/\s+/g, "");
    if (!body) continue;
    const key = body.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`#${body.toLowerCase()}`);
    if (out.length === MAX_TAGS) break;
  }
  return out;
}

export function truncateCaption(text: string): string {
  const t = text.trim();
  if (t.length <= MAX_CAPTION) return t;
  const cut = t.slice(0, MAX_CAPTION + 1);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : t.slice(0, MAX_CAPTION)).trim();
}

/**
 * Hashtags with a past year (e.g. #tet2024) are moved to the right year:
 * Tết tags to the upcoming Tết, others to this year. Numbers outside 2000–2099 are left alone.
 */
export function fixHashtagYears(tags: string[], now = new Date()): string[] {
  const thisYear = vnYear(now);
  const tetYear = upcomingTetYear(now);
  return tags.map((tag) =>
    tag.replace(/20\d{2}/g, (y) => {
      const target = /tet|tết/i.test(tag) ? tetYear : thisYear;
      return Number(y) < target ? String(target) : y;
    }),
  );
}

export function buildCaptionPrompt(config: ProjectConfig, scenes: ScriptScene[], now = new Date(), p: ProductCtx = legacyCtx(config)): string {
  const mode = promptMode(config.templateId, p);
  const lines = `Lời thoại video: ${scenes.map((s) => s.dialogue).filter(Boolean).join(" ") || "(không có lời thoại)"}`;
  if (mode !== "sales") {
    // Content for views: a curiosity caption; with a product only a light pointer to the shop link.
    return [
      "Viết caption đăng TikTok/Facebook bằng tiếng Việt cho video ngắn dưới đây.",
      `${dateContext(now)} Hashtag hoặc caption có năm thì phải dùng đúng năm này, không dùng năm đã qua.`,
      config.idea ? `Ý tưởng video: ${config.idea}` : "",
      "Caption tối đa 300 ký tự, gây tò mò, hợp nội dung, không dùng hashtag trong caption.",
      mode === "soft" ? "Kết bằng một câu nhẹ mời xem món hàng, ví dụ “link ở giỏ hàng/bio”." : "",
      "Thêm 5 đến 10 hashtag liên quan (không dấu cách).",
      lines,
    ]
      .filter(Boolean)
      .join("\n");
  }
  return [
    "Viết caption đăng TikTok bằng tiếng Việt cho video bán hàng dưới đây.",
    `${dateContext(now)} Hashtag hoặc caption có năm thì phải dùng đúng năm này, không dùng năm đã qua.`,
    p.name.trim() ? `Sản phẩm: ${p.name.trim()}. Bắt buộc nhắc tên sản phẩm.` : `Sản phẩm: ${productLabel(p)}.`,
    "Caption tối đa 300 ký tự, giọng thân thiện, có lời kêu gọi mua hàng, không dùng hashtag trong caption.",
    "Thêm 5 đến 10 hashtag liên quan (không dấu cách).",
    lines,
  ].join("\n");
}

const Output = z.object({ caption: z.string().min(1), hashtags: z.array(z.string()) });

export async function generateCaption(
  ai: GoogleGenAI,
  config: ProjectConfig,
  scenes: ScriptScene[],
  product: ProductCtx = legacyCtx(config),
): Promise<{ caption: string; hashtags: string[] }> {
  const prompt = buildCaptionPrompt(config, scenes, new Date(), product);

  let res;
  try {
    res = await withModelFallback(parseModelList(env.GEMINI_TEXT_MODEL), (model) => ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: { caption: { type: Type.STRING }, hashtags: { type: Type.ARRAY, items: { type: Type.STRING } } },
          required: ["caption", "hashtags"],
        },
      },
    }));
  } catch (err) {
    throw mapGoogleError(err);
  }
  try {
    const out = Output.parse(JSON.parse(res.text ?? ""));
    return { caption: truncateCaption(out.caption), hashtags: fixHashtagYears(normalizeHashtags(out.hashtags)) };
  } catch (err) {
    throw new UserError(CAPTION_FAILED, err);
  }
}

/** Generates and stores the caption for a finished render. */
export async function captionRender(ai: GoogleGenAI, renderId: string): Promise<{ caption: string; hashtags: string[] }> {
  const render = await db.render.findUniqueOrThrow({
    where: { id: renderId },
    include: { project: { include: { scenes: { orderBy: { index: "asc" } }, assets: { select: { kind: true } } } } },
  });
  const config = ProjectConfigSchema.parse(render.project.config);
  const product = productCtx(config, render.project.assets);
  const result =
    env.MEDIA_MODE === "offline" ? offlineCaption(config, new Date(), product) : await generateCaption(ai, config, render.project.scenes, product);
  await db.render.update({ where: { id: renderId }, data: result });
  return result;
}
