import { env } from "@/lib/env";
import type { ProjectConfig, Template } from "@/lib/project/options";
import { dateContext } from "@/lib/project/dates";

export const FIXED_CONSTRAINT = "Giữ nguyên nhân vật, bối cảnh, sản phẩm. Không tự ý thay đổi. Không làm biến dạng.";

export const ACCENTS = {
  bac: "giọng miền Bắc (Hà Nội)",
  nam: "giọng miền Nam (Sài Gòn)",
  tay: "giọng miền Tây Nam Bộ",
} as const;

export const voiceLabel = (c: Pick<ProjectConfig, "voice" | "region">) =>
  `${c.voice === "nu" ? "giọng nữ" : "giọng nam"} ${ACCENTS[c.region]}`;

/** Rough Vietnamese speaking budget: ~3.5 syllables/second at normal speed, 85% fill. */
export const maxSyllables = (rate: number) => Math.round(env.SCENE_SECONDS * 3.5 * rate * 0.85);

type SceneText = { description: string; camera: string; action: string; dialogue: string };

const faceLine = (c: Pick<ProjectConfig, "faceMode">) =>
  c.faceMode === "lo_mat" ? "Nhân vật lộ mặt, nhìn vào camera." : "Góc nhìn POV thứ nhất, chỉ thấy tay, không lộ mặt.";

/** Prompt for one scene's still image (first frame of the scene video). */
export function buildImagePrompt(s: SceneText, c: ProjectConfig): string {
  return [
    "Tạo một ảnh chụp chân thực, khung dọc 9:16, dùng đúng nhân vật và sản phẩm trong ảnh tham chiếu.",
    `Cảnh: ${s.description}`,
    `Góc máy: ${s.camera}. Hành động: ${s.action}.`,
    faceLine(c),
    `Phong cách hình ảnh: ${c.visualStyle}. Biểu cảm, thần thái: ${c.mood}.`,
    `Sản phẩm: ${c.productName}. ${FIXED_CONSTRAINT}`,
    "Không chèn chữ, logo hay watermark vào ảnh.",
  ].join("\n");
}

const RATE_WORDS: Record<number, string> = { 0.8: "chậm rãi", 1: "tự nhiên", 1.2: "hơi nhanh", 1.4: "nhanh, nhiều năng lượng" };

/** Prompt for animating one scene still into a video clip. */
export function buildVideoPrompt(s: SceneText, c: ProjectConfig, audioMode: "veo" | "tts"): string {
  const speech =
    audioMode === "veo" && s.dialogue
      ? `Nhân vật nói bằng tiếng Việt, ${voiceLabel(c)}, tốc độ ${RATE_WORDS[c.speechRate]}, khẩu hình khớp lời: "${s.dialogue}"`
      : "Không có lời nói, chỉ có âm thanh môi trường nhẹ.";
  return [
    `Video dọc 9:16 bắt đầu từ ảnh đã cho. ${s.description}`,
    `Hành động: ${s.action}. Góc máy: ${s.camera}.`,
    `Phong cách: ${c.visualStyle}. Thần thái: ${c.mood}.`,
    speech,
    `${FIXED_CONSTRAINT} Không chèn chữ hay phụ đề vào video.`,
  ].join("\n");
}

export function buildScriptPrompt(c: ProjectConfig, t: Template, now = new Date()): string {
  const face = c.faceMode === "lo_mat" ? "Nhân vật lộ mặt, nói trực tiếp vào camera." : "Góc nhìn POV thứ nhất, chỉ thấy tay nhân vật, không lộ mặt.";
  const dialogue = !c.dialogue
    ? "Video không có lời thoại: để trống trường dialogue ở mọi cảnh."
    : c.speechMode === "nguyen_van"
      ? `Chia nguyên văn lời thoại dưới đây vào các cảnh, không sửa, không thêm, không bớt chữ nào:\n"""\n${c.verbatimScript}\n"""`
      : `Tự viết lời thoại tiếng Việt tự nhiên, đời thường, ${voiceLabel(c)}, dùng từ ngữ địa phương phù hợp. Mỗi cảnh tối đa ${maxSyllables(c.speechRate)} âm tiết.`;

  return [
    "Bạn là biên kịch video ngắn bán hàng trên TikTok tại Việt Nam.",
    `${dateContext(now)} Nếu nhắc tới năm thì dùng đúng năm này, không dùng năm đã qua.`,
    `Viết kịch bản gồm đúng ${c.sceneCount} cảnh, mỗi cảnh dài ${env.SCENE_SECONDS} giây, video dọc 9:16.`,
    `Kiểu video: ${t.name}. ${t.scriptGuidance}`,
    `Sản phẩm: ${c.productName}.`,
    c.idea ? `Ý tưởng của người bán: ${c.idea}` : "",
    face,
    `Phong cách hình ảnh: ${c.visualStyle}. Biểu cảm, thần thái: ${c.mood}.`,
    `Ảnh đính kèm: ảnh nhân vật (nếu có) rồi ảnh sản phẩm. ${FIXED_CONSTRAINT}`,
    dialogue,
    "Mỗi cảnh gồm: description (mô tả hình ảnh chi tiết để tạo ảnh), camera (góc máy), action (hành động trong cảnh), dialogue (lời thoại tiếng Việt). Chỉ trả về JSON.",
  ]
    .filter(Boolean)
    .join("\n");
}
