import { Type, type GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "@/lib/env";
import { UserError, mapGoogleError } from "@/lib/google/errors";
import { parseModelList, withModelFallback } from "@/lib/google/fallback";
import { HEADLINE_MAX, SUBLINE_MAX, type Purpose, type TextPosition } from "@/lib/images/purposes";

export type IdeaInput = {
  purpose: Purpose;
  prompt: string;
  count: number;
  withText: boolean;
  position: TextPosition;
  hasCharacter: boolean;
  hasProduct: boolean;
};
export type ImageIdea = { idea: string; headline: string | null; subline: string | null };

export const NO_IDEAS = "Không nghĩ được ý tưởng ảnh, vui lòng thử lại";
const PLACE: Record<TextPosition, string> = { tren: "phần trên", giua: "phần giữa", duoi: "phần dưới" };

const GOAL: Record<Purpose, string> = {
  post: "ảnh đăng kèm bài viết trên mạng xã hội, đẹp, tự nhiên, gây chú ý khi lướt",
  ad: "ảnh quảng cáo sản phẩm, sản phẩm nổi bật, rõ ràng, hấp dẫn người mua",
  thumbnail: "ảnh bìa (thumbnail) video YouTube, bố cục mạnh, tương phản cao, gây tò mò để người xem bấm vào",
};

const TEXT_ASK: Record<Purpose, string> = {
  post: `"headline": một câu ngắn (tối đa ${HEADLINE_MAX} ký tự) để in lên ảnh; "subline": null.`,
  ad: `"headline": lợi ích chính hoặc giá (tối đa ${HEADLINE_MAX} ký tự); "subline": lời kêu gọi mua thật ngắn như "Mua ngay" (tối đa ${SUBLINE_MAX} ký tự).`,
  thumbnail: `"headline": tiêu đề lớn 3–6 chữ, gây tò mò (tối đa ${HEADLINE_MAX} ký tự); "subline": null.`,
};

/** One Gemini text call: `count` ideas that differ in composition, angle, setting and light. */
export function buildIdeasPrompt(input: IdeaInput): string {
  const refs = [input.hasProduct ? "ảnh sản phẩm thật" : "", input.hasCharacter ? "ảnh người mẫu/nhân vật" : ""].filter(Boolean).join(" và ");
  return [
    `Bạn là giám đốc sáng tạo. Hãy nghĩ ${input.count} ý tưởng cho ${GOAL[input.purpose]}.`,
    `Mô tả của khách: ${input.prompt.trim()}`,
    refs ? `Khách đã gửi ${refs}; ý tưởng phải dùng đúng sản phẩm/người đó.` : "",
    `${input.count} ý tưởng phải khác hẳn nhau về bố cục, góc chụp, bối cảnh và ánh sáng, không lặp lại.`,
    `Mỗi ý tưởng có "idea": mô tả cảnh bằng tiếng Việt (2–3 câu) để họa sĩ vẽ, không có chữ trong ảnh.`,
    input.withText
      ? `Trong "idea" phải chừa một khoảng trống sạch ở ${PLACE[input.position]} ảnh để in chữ sau. Viết tiếng Việt có dấu. ${TEXT_ASK[input.purpose]}`
      : `"headline" và "subline" để null.`,
    `Trả về JSON {"ideas": [...]} đúng ${input.count} phần tử.`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The image-model prompt for one idea: the model never draws text, Muse adds it afterwards. */
export function buildStillPrompt(idea: ImageIdea, input: Pick<IdeaInput, "purpose" | "withText" | "position" | "hasCharacter" | "hasProduct">): string {
  return [
    `Tạo một ${GOAL[input.purpose]}.`,
    idea.idea,
    input.hasProduct ? "Giữ sản phẩm giống hệt ảnh sản phẩm gửi kèm (hình dáng, màu, nhãn)." : "",
    input.hasCharacter ? "Giữ đúng gương mặt và dáng người trong ảnh nhân vật gửi kèm." : "",
    "Không vẽ bất kỳ chữ, số, logo hay hình mờ (watermark) nào trong ảnh.",
    input.withText ? `Chừa khoảng trống sạch, ít chi tiết ở ${PLACE[input.position]} ảnh để in chữ sau.` : "",
    "Ảnh chất lượng cao, ánh sáng đẹp, chân thực.",
  ]
    .filter(Boolean)
    .join("\n");
}

const clip = (s: string | null | undefined, max: number) => {
  const t = (s ?? "").trim();
  return t ? t.slice(0, max) : null;
};

/** Exactly `count` ideas: extra dropped, missing ones reuse earlier ideas marked as variations; text per purpose. */
export function fitIdeas(raw: ImageIdea[], input: IdeaInput): ImageIdea[] {
  const usable = raw.filter((i) => i.idea?.trim());
  if (!usable.length) throw new UserError(NO_IDEAS);
  return Array.from({ length: input.count }, (_, n) => {
    const base = usable[n % usable.length];
    const variation = n >= usable.length ? n - usable.length + 1 : 0;
    return {
      idea: variation ? `${base.idea.trim()} (biến thể ${variation})` : base.idea.trim(),
      headline: input.withText ? clip(base.headline, HEADLINE_MAX) : null,
      subline: input.withText && input.purpose === "ad" ? clip(base.subline, SUBLINE_MAX) : null,
    };
  });
}

const Output = z.object({
  ideas: z.array(z.object({ idea: z.string(), headline: z.string().nullish(), subline: z.string().nullish() })),
});

export async function generateIdeas(ai: GoogleGenAI, input: IdeaInput): Promise<ImageIdea[]> {
  let res;
  try {
    res = await withModelFallback(parseModelList(env.GEMINI_TEXT_MODEL), (model) =>
      ai.models.generateContent({
        model,
        contents: buildIdeasPrompt(input),
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ideas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { idea: { type: Type.STRING }, headline: { type: Type.STRING, nullable: true }, subline: { type: Type.STRING, nullable: true } },
                  required: ["idea"],
                },
              },
            },
            required: ["ideas"],
          },
        },
      }),
    );
  } catch (err) {
    throw mapGoogleError(err);
  }
  let parsed;
  try {
    parsed = Output.safeParse(JSON.parse(res.text ?? ""));
  } catch {
    throw new UserError(NO_IDEAS);
  }
  if (!parsed.success) throw new UserError(NO_IDEAS);
  return fitIdeas(parsed.data.ideas.map((i) => ({ idea: i.idea, headline: i.headline ?? null, subline: i.subline ?? null })), input);
}

const OFFLINE_SCENES = [
  "Ảnh chụp cận cảnh trên nền màu trơn, ánh sáng studio mềm",
  "Bối cảnh đời thường trong nhà, ánh sáng tự nhiên từ cửa sổ",
  "Góc chụp từ trên xuống, bố cục gọn, nhiều khoảng trống",
  "Ngoài trời buổi chiều, nắng vàng, hậu cảnh mờ",
  "Bố cục lệch một bên, tương phản mạnh, màu nổi",
];

/** Offline test mode: template ideas, no Google call. */
export function offlineIdeas(input: IdeaInput): ImageIdea[] {
  const headline = input.prompt.trim().split(/\s+/).slice(0, 6).join(" ");
  return fitIdeas(
    Array.from({ length: input.count }, (_, n) => ({
      idea: `${OFFLINE_SCENES[n % OFFLINE_SCENES.length]} (${n + 1}): ${input.prompt.trim()}`,
      headline,
      subline: "Mua ngay",
    })),
    input,
  );
}
