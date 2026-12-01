import { Type, type GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "@/lib/env";
import type { ProjectConfig, Template } from "@/lib/project/options";
import { buildScriptPrompt } from "@/lib/project/prompts";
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

export async function generateScript(ai: GoogleGenAI, config: ProjectConfig, template: Template, refs: RefImage[]): Promise<Script> {
  let res;
  try {
    res = await withModelFallback(parseModelList(env.GEMINI_TEXT_MODEL), (model) => ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            ...refs.map((r) => ({ inlineData: { mimeType: r.mime, data: r.data.toString("base64") } })),
            { text: buildScriptPrompt(config, template) },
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
  return {
    globalStyle: parsed.globalStyle.trim(),
    scenes: parsed.scenes.map((s) => ({ ...s, title: s.title.trim(), dialogue: config.dialogue ? s.dialogue.trim() : "" })),
  };
}
