import { describe, it, expect } from "vitest";
import { buildScriptPrompt, FIXED_CONSTRAINT, voiceLabel } from "@/lib/project/prompts";
import { ProjectConfigSchema, getTemplate } from "@/lib/project/options";

const config = ProjectConfigSchema.parse({
  templateId: "review", faceMode: "lo_mat", visualStyle: "Vlog thực tế", mood: "Vui tươi, năng lượng",
  idea: "Tạo video nhân vật review sản phẩm", productName: "Dê nỉ nhung", dialogue: true, region: "nam",
  voice: "nu", speechRate: 1.2, speechMode: "tu_nhien", sceneCount: 4,
});
const template = getTemplate("review")!;

describe("buildScriptPrompt", () => {
  it("names the southern Saigon accent", () => {
    expect(buildScriptPrompt(config, template)).toContain("giọng miền Nam (Sài Gòn)");
  });
  it("includes the fixed constraint sentence", () => {
    expect(FIXED_CONSTRAINT).toBe("Giữ nguyên nhân vật, bối cảnh, sản phẩm. Không tự ý thay đổi. Không làm biến dạng.");
    expect(buildScriptPrompt(config, template)).toContain(FIXED_CONSTRAINT);
  });
  it("asks for exactly sceneCount scenes and includes product, idea and template guidance", () => {
    const p = buildScriptPrompt(config, template);
    expect(p).toContain("đúng 4 cảnh");
    expect(p).toContain("Dê nỉ nhung");
    expect(p).toContain("Tạo video nhân vật review sản phẩm");
    expect(p).toContain(template.scriptGuidance);
  });
  it("in nguyen_van mode embeds the script and forbids rewriting it", () => {
    const p = buildScriptPrompt({ ...config, speechMode: "nguyen_van", verbatimScript: "Mấy bạn ơi đừng treo đồ cũ nữa nè." }, template);
    expect(p).toContain("Mấy bạn ơi đừng treo đồ cũ nữa nè.");
    expect(p).toContain("Chia nguyên văn lời thoại dưới đây vào các cảnh, không sửa, không thêm, không bớt chữ nào");
  });
  it("tells Gemini today's date so dialogue never names a past year", () => {
    const p = buildScriptPrompt(config, template, new Date("2026-12-01T10:00:00+07:00"));
    expect(p).toContain("Hôm nay là 01/12/2026, Tết sắp tới là Tết 2027");
  });

  it("asks for empty dialogue when dialogue is off", () => {
    expect(buildScriptPrompt({ ...config, dialogue: false }, template)).toContain("Video không có lời thoại: để trống trường dialogue");
  });
});

describe("config v2 prompts", () => {
  it("names the hook for scene 1 unless it is automatic", () => {
    expect(buildScriptPrompt({ ...config, hook: "cau_hoi" }, template)).toContain("Cảnh 1 mở đầu kiểu: Câu hỏi gây tò mò");
    expect(buildScriptPrompt(config, template)).not.toContain("Cảnh 1 mở đầu kiểu");
  });
  it("explains lồng tiếng: off-screen narration, character does not speak", () => {
    const p = buildScriptPrompt({ ...config, speechMode: "long_tieng" }, template);
    expect(p).toContain("Lời thoại là giọng đọc lồng tiếng ngoài khung hình, nhân vật không nói trực tiếp");
  });
  it("labels the chosen voice preset", () => {
    expect(voiceLabel({ ...config, voicePreset: "nam-nam-nangdong", voice: "nam" })).toContain("Nam Sài Gòn (Năng động)");
  });
  it("asks for a global style and a title per scene", () => {
    const p = buildScriptPrompt(config, template);
    expect(p).toContain("globalStyle");
    expect(p).toContain("title");
  });
});
