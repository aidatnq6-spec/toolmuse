import { join } from "node:path";
import { brandPromptBlock } from "@/lib/brand/handoff-text";
import type { ClaimedBuild } from "@/runner/client";

export const RESULT_FILE = "muse-result.json";

/** The skill's starter prompt with the user's input, then fixed instructions for running unattended. */
export function buildPrompt(b: ClaimedBuild, input: "footage" | "script", workDir: string): string {
  const { folder, script, note } = b.input;
  let p = input === "footage" ? `${b.starterPrompt} ${folder ?? ""}`.trimEnd() : `${b.starterPrompt}\n${script ?? ""}`.trimEnd();
  if (input === "footage" && script) p += `\n\nKịch bản:\n${script}`;
  if (note) p += `\n\nGhi chú của người dùng: ${note}`;
  if (b.brand) p += `\n\n${brandPromptBlock(b.brand)}`;
  const resultPath = join(workDir, RESULT_FILE);
  return `${p}

--- Muse ---
Bạn đang chạy tự động, không có ai trả lời. Không hỏi lại; thiếu đầu vào bắt buộc thì dừng và báo lỗi như dưới.
Sau mỗi bước lớn, in đúng một dòng: MUSE_STEP: <mô tả ngắn bằng tiếng Việt>
Khi xong, ghi file ${resultPath} với nội dung {"video": "<đường dẫn tuyệt đối tới file MP4 cuối cùng>"}.
Nếu không làm được, ghi {"error": "<lý do ngắn gọn cho người dùng>"} vào cùng file đó.`;
}
