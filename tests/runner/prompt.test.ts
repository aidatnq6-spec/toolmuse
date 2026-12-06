import { describe, it, expect } from "vitest";
import { buildPrompt } from "@/runner/prompt";
import type { ClaimedBuild } from "@/runner/client";

const base: ClaimedBuild = { id: "b1", projectId: "p1", templateId: "concept-02-lam-phat-long", starterPrompt: "/concept-02-lam-phat-long Dựng video từ đường dẫn thư mục:", input: {} };
const workDir = "C:\\muse-runner\\b1";

describe("buildPrompt", () => {
  it("footage: folder after the starter prompt, then script, note and the Muse instructions", () => {
    const p = buildPrompt({ ...base, input: { folder: "E:\\DEMO 03", script: "Mở đầu", note: "nhạc nhẹ" } }, "footage", workDir);
    expect(p.startsWith("/concept-02-lam-phat-long Dựng video từ đường dẫn thư mục: E:\\DEMO 03")).toBe(true);
    expect(p).toContain("\n\nKịch bản:\nMở đầu");
    expect(p).toContain("\n\nGhi chú của người dùng: nhạc nhẹ");
    expect(p).toContain("Không hỏi lại");
    expect(p).toContain("MUSE_STEP:");
    expect(p).toContain(`${workDir}\\muse-result.json`);
    expect(p).toContain('{"video":');
    expect(p).toContain('{"error":');
  });

  it("script: the script on the line after the starter prompt; no empty sections", () => {
    const p = buildPrompt({ ...base, starterPrompt: "/video-ai-animation-dang-02", input: { script: "Sách giúp ngủ ngon" } }, "script", workDir);
    expect(p.startsWith("/video-ai-animation-dang-02\nSách giúp ngủ ngon")).toBe(true);
    expect(p).not.toContain("Kịch bản:");
    expect(p).not.toContain("Ghi chú của người dùng");
  });

  it("the brand block comes before the Muse instructions", () => {
    const brand = {
      ten: "Chú Nâu",
      mau_chinh: "#112233",
      mau_nhan: "#F9B800",
      mau_chu: "#FFFFFF",
      font_tieu_de: { ten: "Lexend", link: "http://x/l.ttf" },
      font_noi_dung: { ten: "Be Vietnam Pro", link: "http://x/b.ttf" },
      logo: "http://x/logo.png",
    };
    const p = buildPrompt({ ...base, input: { folder: "E:\A" }, brand }, "footage", workDir);
    expect(p).toContain("Thương hiệu: Chú Nâu");
    expect(p).toContain("#F9B800");
    expect(p).toContain("http://x/logo.png");
    expect(p.indexOf("Thương hiệu")).toBeLessThan(p.indexOf("--- Muse ---"));
    expect(buildPrompt({ ...base, brand: null }, "script", workDir)).not.toContain("Thương hiệu");
  });
});
