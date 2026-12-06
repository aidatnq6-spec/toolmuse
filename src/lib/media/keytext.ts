import { Type, type GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "@/lib/env";
import { parseModelList, withModelFallback } from "@/lib/google/fallback";

const MAX_PHRASES = 2;
const MAX_WORDS = 3;
const MAX_CHARS = 24;

const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase("vi-VN");

const WORD_CHAR = /[\p{L}\d]/u;

/** First index of `key` in `text` that is not part of a longer word ("giá" is not in "cảm giác"). */
function wholeWordIndex(text: string, key: string): number {
  for (let i = text.indexOf(key); i >= 0; i = text.indexOf(key, i + 1)) {
    const before = text[i - 1];
    const after = text[i + key.length];
    if ((!before || !WORD_CHAR.test(before)) && (!after || !WORD_CHAR.test(after))) return i;
  }
  return -1;
}

/**
 * Phrases that really occur in the line (case-insensitive), 1–3 words and ≤ 24 characters,
 * returned in the line's own spelling, without duplicates, at most two.
 */
export function validKeytexts(dialogue: string, phrases: string[]): string[] {
  const line = dialogue.normalize("NFC");
  const folded = fold(line);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of phrases) {
    const phrase = raw.normalize("NFC").replace(/\s+/g, " ").trim();
    if (!phrase || phrase.length > MAX_CHARS || phrase.split(" ").length > MAX_WORDS) continue;
    const key = fold(phrase);
    const index = wholeWordIndex(folded, key);
    if (index < 0 || seen.has(key) || fold(line.slice(index, index + phrase.length)) !== key) continue;
    seen.add(key);
    out.push(line.slice(index, index + phrase.length));
    if (out.length === MAX_PHRASES) break;
  }
  return out;
}

/** Without AI: a number or price if the line has one, else its longest word of 4+ letters. */
export function ruleKeytext(dialogue: string): string[] {
  const line = dialogue.normalize("NFC");
  const number = line.match(/\d[\d.,]*(?:\s(?:triệu|nghìn|ngàn|tỷ)(?!\p{L})|%|\p{L}*)/iu)?.[0].replace(/[.,]+$/, "");
  if (number) return [number];
  let best = "";
  for (const word of line.match(/\p{L}+/gu) ?? []) if (word.length >= 4 && word.length > best.length) best = word;
  return best ? [best] : [];
}

const Output = z.array(z.array(z.string()));

function prompt(dialogues: string[]): string {
  return [
    "Dưới đây là lời thoại từng cảnh của một video bán hàng ngắn, đánh số từ 0.",
    `Với mỗi cảnh, chọn tối đa ${MAX_PHRASES} cụm từ khóa ngắn (1–${MAX_WORDS} từ) đáng nhấn mạnh nhất: con số, giá, ưu đãi, lợi ích, tên sản phẩm.`,
    "Chép nguyên văn cụm từ đúng như trong lời thoại, không sửa, không thêm. Cảnh không có lời thoại thì trả mảng rỗng.",
    "Trả về một mảng JSON gồm đúng một mảng cho mỗi cảnh, theo thứ tự.",
    ...dialogues.map((d, i) => `${i}: ${d.trim() || "(không có lời thoại)"}`),
  ].join("\n");
}

/**
 * Key phrases per scene for the Keytext layer: one Gemini call, every phrase checked against its line,
 * rule-based for scenes Gemini left empty and for everything when there is no client or the call fails.
 * Never throws: a render must not fail because of keytext.
 */
export async function pickKeytexts(ai: GoogleGenAI | null, dialogues: string[]): Promise<string[][]> {
  const rules = () => dialogues.map((d) => (d.trim() ? ruleKeytext(d) : []));
  if (!ai || !dialogues.some((d) => d.trim())) return rules();
  try {
    const res = await withModelFallback(parseModelList(env.GEMINI_TEXT_MODEL), (model) =>
      ai.models.generateContent({
        model,
        contents: prompt(dialogues),
        config: {
          responseMimeType: "application/json",
          responseSchema: { type: Type.ARRAY, items: { type: Type.ARRAY, items: { type: Type.STRING } } },
        },
      }),
    );
    const picked = Output.parse(JSON.parse(res.text ?? ""));
    return dialogues.map((d, i) => {
      if (!d.trim()) return [];
      const valid = validKeytexts(d, picked[i] ?? []);
      return valid.length ? valid : ruleKeytext(d);
    });
  } catch (err) {
    console.warn("[keytext] Gemini pick failed, using rules:", (err as Error)?.message);
    return rules();
  }
}
