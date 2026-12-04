import { Type, type GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "@/lib/env";
import type { ProjectConfig, Template } from "@/lib/project/options";
import { buildScriptPrompt, maxSyllables, voiceLabel, type ScriptSource } from "@/lib/project/prompts";
import { legacyCtx, type ProductCtx } from "@/lib/project/product";
import { countSyllables } from "@/lib/project/speech";
import { MSG, UserError, mapGoogleError } from "@/lib/google/errors";
import { parseModelList, withModelFallback } from "@/lib/google/fallback";

export type ScriptScene = { description: string; camera: string; action: string; dialogue: string };
export type Script = { globalStyle: string; scenes: (ScriptScene & { title: string })[] };
export type RefImage = { mime: string; data: Buffer };

const SceneSchema = z.object({ title: z.string().default(""), description: z.string().min(1), camera: z.string(), action: z.string(), dialogue: z.string() });
const ScriptSchema = z.object({ globalStyle: z.string().default(""), scenes: z.array(SceneSchema) });

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    globalStyle: { type: Type.STRING },
    scenes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          camera: { type: Type.STRING },
          action: { type: Type.STRING },
          dialogue: { type: Type.STRING },
        },
        required: ["title", "description", "camera", "action", "dialogue"],
      },
    },
  },
  required: ["globalStyle", "scenes"],
};

export async function generateScript(
  ai: GoogleGenAI,
  config: ProjectConfig,
  template: Template,
  refs: RefImage[],
  product: ProductCtx = legacyCtx(config),
  source: ScriptSource = {},
): Promise<Script> {
  let res;
  try {
    res = await withModelFallback(parseModelList(env.GEMINI_TEXT_MODEL), (model) => ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            ...refs.map((r) => ({ inlineData: { mimeType: r.mime, data: r.data.toString("base64") } })),
            { text: buildScriptPrompt(config, template, new Date(), product, source) },
          ],
        },
      ],
      config: { responseMimeType: "application/json", responseSchema },
    }));
  } catch (err) {
    throw mapGoogleError(err);
  }

  if (res.promptFeedback?.blockReason) throw new UserError(MSG.blockedPrompt);

  let parsed;
  try {
    parsed = ScriptSchema.parse(JSON.parse(res.text ?? ""));
  } catch (err) {
    throw new UserError(MSG.badScript, err);
  }
  if (parsed.scenes.length !== config.sceneCount) throw new UserError(MSG.badScript);
  const scenes = parsed.scenes.map((s) => ({ ...s, title: s.title.trim(), dialogue: config.dialogue ? s.dialogue.trim() : "" }));
  // Verbatim lines are the seller's own words: never rewritten, the Studio only warns.
  if (config.dialogue && config.speechMode !== "nguyen_van") await shortenLongLines(ai, scenes, config, product);
  return { globalStyle: parsed.globalStyle.trim(), scenes };
}

/**
 * The prompt asks for at most `maxSyllables` per line, but models overshoot, and a line longer than the clip
 * gets its end swallowed. One extra call rewrites only the lines that are over; on any failure the
 * original lines stay (the Studio shows which ones are too long).
 */
async function shortenLongLines(ai: GoogleGenAI, scenes: { dialogue: string }[], config: ProjectConfig, product: ProductCtx): Promise<void> {
  const budget = maxSyllables(config.speechRate);
  const long = scenes.map((s, i) => ({ i, text: s.dialogue })).filter((x) => countSyllables(x.text) > budget);
  if (!long.length) return;
  const prompt = [
    `Rút gọn từng câu thoại tiếng Việt dưới đây để mỗi câu tối đa ${budget} âm tiết (đếm mỗi chữ là một âm tiết).`,
    product.name.trim()
      ? `Giữ ý chính, giữ ${voiceLabel(config)} và từ ngữ địa phương, giữ tên sản phẩm "${product.name.trim()}".`
      : `Giữ ý chính, giữ ${voiceLabel(config)} và từ ngữ địa phương.`,
    `Trả về JSON là mảng đúng ${long.length} chuỗi, cùng thứ tự.`,
    ...long.map((x, k) => `${k + 1}. ${x.text}`),
  ].join("\n");
  try {
    const res = await withModelFallback(parseModelList(env.GEMINI_TEXT_MODEL), (model) =>
      ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json", responseSchema: { type: Type.ARRAY, items: { type: Type.STRING } } },
      }),
    );
    const lines = z.array(z.string()).length(long.length).parse(JSON.parse(res.text ?? ""));
    long.forEach((x, k) => {
      const line = lines[k].trim();
      if (line && countSyllables(line) < countSyllables(x.text)) scenes[x.i].dialogue = line;
    });
  } catch {
    // Keep the original lines; the script itself is fine.
  }
}
