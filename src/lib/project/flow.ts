import type { ProjectConfig } from "@/lib/project/options";
import { FIXED_CONSTRAINT, voiceLabel } from "@/lib/project/prompts";

/**
 * Helpers for the manual "Muse + Google Flow" workflow: Muse writes the prompt, the user makes the clip
 * in Flow (with their Google AI subscription) and uploads it back. Muse never drives Flow itself.
 */

type SceneText = { title?: string; description: string; camera: string; action: string; dialogue: string };

/** A ready-to-paste Flow prompt for one scene (Vietnamese, with the chosen voice, ratio and length). */
export function buildFlowPrompt(s: SceneText, c: ProjectConfig, globalStyle: string, seconds: number): string {
  const ratio = c.aspectRatio === "16:9" ? "khung ngang 16:9" : "khung dọc 9:16";
  const speech = !s.dialogue
    ? "Không có lời nói, chỉ có âm thanh môi trường nhẹ."
    : c.speechMode === "long_tieng"
      ? `Giọng đọc lồng tiếng tiếng Việt ngoài khung hình, ${voiceLabel(c)}, đọc: "${s.dialogue}". Nhân vật không nhép miệng.`
      : `Nhân vật nói tiếng Việt, ${voiceLabel(c)}, khẩu hình khớp lời: "${s.dialogue}"`;
  return [
    `Video ${ratio}, dài ${seconds} giây, chân thực.`,
    globalStyle ? `Phong cách chung: ${globalStyle}` : "",
    `Cảnh: ${s.description}`,
    `Hành động: ${s.action}. Góc máy: ${s.camera}.`,
    `Phong cách hình ảnh: ${c.visualStyle}. Thần thái: ${c.mood}. Sản phẩm: ${c.productName}.`,
    speech,
    `${FIXED_CONSTRAINT} Không chèn chữ hay phụ đề vào video.`,
  ]
    .filter(Boolean)
    .join("\n");
}

const naturalKey = (name: string) => name.replace(/\d+/g, (d) => d.padStart(8, "0")).toLowerCase();

/** Puts clips downloaded from Flow into the scenes in order: files sorted by name (clip 2 before clip 10). */
export function assignClipsToScenes<F extends { name: string }>(
  files: F[],
  scenes: { id: string; index: number }[],
): { file: F; sceneId: string }[] {
  const sortedFiles = [...files].sort((a, b) => naturalKey(a.name).localeCompare(naturalKey(b.name)));
  const sortedScenes = [...scenes].sort((a, b) => a.index - b.index);
  return sortedFiles.slice(0, sortedScenes.length).map((file, i) => ({ file, sceneId: sortedScenes[i].id }));
}
