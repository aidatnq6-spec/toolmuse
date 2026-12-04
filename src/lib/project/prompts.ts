import { env } from "@/lib/env";
import { HOOKS, getVoicePreset, type ProjectConfig, type Template } from "@/lib/project/options";
import { dateContext } from "@/lib/project/dates";
import { speechBudget } from "@/lib/project/speech";

export const FIXED_CONSTRAINT = "Giữ nguyên nhân vật, bối cảnh, sản phẩm. Không tự ý thay đổi. Không làm biến dạng.";

export const ACCENTS = {
  bac: "giọng miền Bắc (Hà Nội)",
  nam: "giọng miền Nam (Sài Gòn)",
  tay: "giọng miền Tây Nam Bộ",
} as const;

/** "giọng nữ giọng miền Nam (Sài Gòn) – Nữ Sài Gòn (Trẻ trung): trẻ trung, nhí nhảnh…" */
export function voiceLabel(c: Pick<ProjectConfig, "voice" | "region"> & { voicePreset?: string }): string {
  const base = `${c.voice === "nu" ? "giọng nữ" : "giọng nam"} ${ACCENTS[c.region]}`;
  const preset = c.voicePreset ? getVoicePreset(c.voicePreset) : undefined;
  return preset ? `${base} – ${preset.label}: ${preset.style}` : base;
}

/** Rough Vietnamese speaking budget for one scene (see speech.ts). */
export const maxSyllables = (rate: number) => speechBudget(env.SCENE_SECONDS, rate);

const orientation = (c: Pick<ProjectConfig, "aspectRatio">) => (c.aspectRatio === "16:9" ? "ngang 16:9" : "dọc 9:16");

type SceneText = { description: string; camera: string; action: string; dialogue: string };

const faceLine = (c: Pick<ProjectConfig, "faceMode">) =>
  c.faceMode === "lo_mat" ? "Nhân vật lộ mặt, nhìn vào camera." : "Góc nhìn POV thứ nhất, chỉ thấy tay, không lộ mặt.";

/** Prompt for one scene's still image (first frame of the scene video). */
export function buildImagePrompt(s: SceneText, c: ProjectConfig, globalStyle = ""): string {
  return [
    `Tạo một ảnh chụp chân thực, khung ${orientation(c)}, dùng đúng nhân vật và sản phẩm trong ảnh tham chiếu.`,
    globalStyle ? `Phong cách chung: ${globalStyle}` : "",
    `Cảnh: ${s.description}`,
    `Góc máy: ${s.camera}. Hành động: ${s.action}.`,
    faceLine(c),
    `Phong cách hình ảnh: ${c.visualStyle}. Biểu cảm, thần thái: ${c.mood}.`,
    `Sản phẩm: ${c.productName}. ${FIXED_CONSTRAINT}`,
    "Không chèn chữ, logo hay watermark vào ảnh.",
  ]
    .filter(Boolean)
    .join("\n");
}

const RATE_WORDS: Record<number, string> = { 0.8: "chậm rãi", 1: "tự nhiên", 1.2: "hơi nhanh", 1.4: "nhanh, nhiều năng lượng" };

/** Prompt for animating one scene still into a video clip. */
export function buildVideoPrompt(s: SceneText, c: ProjectConfig, audioMode: "veo" | "tts", globalStyle = ""): string {
  const speech =
    audioMode !== "veo" || !s.dialogue
      ? "Không có lời nói, chỉ có âm thanh môi trường nhẹ."
      : c.speechMode === "long_tieng"
        ? `Giọng đọc lồng tiếng tiếng Việt ngoài khung hình, ${voiceLabel(c)}, tốc độ ${RATE_WORDS[c.speechRate]}, đọc: "${s.dialogue}". Nhân vật không nói, không nhép miệng.`
        : `Nhân vật nói bằng tiếng Việt, ${voiceLabel(c)}, tốc độ ${RATE_WORDS[c.speechRate]}, khẩu hình khớp lời: "${s.dialogue}"`;
  return [
    `Video ${orientation(c)} bắt đầu từ ảnh đã cho. ${s.description}`,
    globalStyle ? `Phong cách chung: ${globalStyle}` : "",
    `Hành động: ${s.action}. Góc máy: ${s.camera}.`,
    `Phong cách: ${c.visualStyle}. Thần thái: ${c.mood}.`,
    speech,
    `${FIXED_CONSTRAINT} Không chèn chữ hay phụ đề vào video.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildScriptPrompt(c: ProjectConfig, t: Template, now = new Date()): string {
  const face =
    c.faceMode === "pov"
      ? "Góc nhìn POV thứ nhất, chỉ thấy tay nhân vật, không lộ mặt."
      : c.speechMode === "long_tieng"
        ? "Nhân vật lộ mặt nhưng không nói trực tiếp."
        : "Nhân vật lộ mặt, nói trực tiếp vào camera.";
  const dialogue = !c.dialogue
    ? "Video không có lời thoại: để trống trường dialogue ở mọi cảnh."
    : c.speechMode === "nguyen_van"
      ? `Chia nguyên văn lời thoại dưới đây vào các cảnh, không sửa, không thêm, không bớt chữ nào:\n"""\n${c.verbatimScript}\n"""`
      : `Tự viết lời thoại tiếng Việt tự nhiên, đời thường, ${voiceLabel(c)}, dùng từ ngữ địa phương phù hợp. Mỗi cảnh tối đa ${maxSyllables(c.speechRate)} âm tiết.`;
  const narration =
    c.dialogue && c.speechMode === "long_tieng"
      ? "Lời thoại là giọng đọc lồng tiếng ngoài khung hình, nhân vật không nói trực tiếp."
      : "";
  const hook = c.hook && c.hook !== "auto" ? `Cảnh 1 mở đầu kiểu: ${HOOKS[c.hook]}.` : "";

  return [
    "Bạn là biên kịch video ngắn bán hàng trên TikTok tại Việt Nam.",
    `${dateContext(now)} Nếu nhắc tới năm thì dùng đúng năm này, không dùng năm đã qua.`,
    `Viết kịch bản gồm đúng ${c.sceneCount} cảnh, mỗi cảnh dài ${env.SCENE_SECONDS} giây, video ${orientation(c)}.`,
    `Kiểu video: ${t.name}. ${t.scriptGuidance}`,
    `Sản phẩm: ${c.productName}.`,
    c.idea ? `Ý tưởng của người bán: ${c.idea}` : "",
    face,
    `Phong cách hình ảnh: ${c.visualStyle}. Biểu cảm, thần thái: ${c.mood}.`,
    `Ảnh đính kèm: ảnh nhân vật (nếu có) rồi ảnh sản phẩm. ${FIXED_CONSTRAINT}`,
    hook,
    dialogue,
    narration,
    "Trả về JSON gồm: globalStyle (1–3 câu mô tả phong cách chung: ánh sáng, màu sắc, bối cảnh, trang phục, dùng cho mọi cảnh) và scenes. Mỗi cảnh gồm: title (tiêu đề ngắn, tối đa 8 chữ), description (mô tả hình ảnh chi tiết để tạo ảnh), camera (góc máy), action (hành động trong cảnh), dialogue (lời thoại tiếng Việt). Chỉ trả về JSON.",
  ]
    .filter(Boolean)
    .join("\n");
}
