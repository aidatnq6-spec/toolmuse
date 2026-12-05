import { describe, it, expect } from "vitest";
import { TemplateInfoSchema, sortTemplates, templateFromSkill } from "@/lib/build/catalog";

const concept02 = JSON.stringify({
  id: "concept-02-lam-phat-long",
  order: 20,
  enabled: true,
  name: "Concept 02 · Lâm Phát Long",
  short_name: "Concept 02 · Lâm Phát Long",
  slash: "/concept-02-lam-phat-long",
  subtitle: "Chữ 3 tầng né mặt, thẻ pháp lý khung đỏ, 80+ SFX, -14 LUFS",
  badge: "Standalone GPU",
  sample_key: "concept_02",
  demo_video: "",
  starter_prompt: "/concept-02-lam-phat-long Dựng video BĐS dọc 9:16 theo mẫu Concept 02 - Lâm Phát Long từ đường dẫn thư mục:",
  version: "1.6.0",
});
const concept = (over: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(concept02), ...over });

describe("templateFromSkill", () => {
  it("reads a concept.json", () => {
    const t = templateFromSkill("concept-02-lam-phat-long", { conceptJson: concept02 });
    expect(t).toMatchObject({
      id: "concept-02-lam-phat-long",
      name: "Concept 02 · Lâm Phát Long",
      subtitle: "Chữ 3 tầng né mặt, thẻ pháp lý khung đỏ, 80+ SFX, -14 LUFS",
      badge: "Standalone GPU",
      input: "footage",
      needsResolve: false,
      order: 20,
      version: "1.6.0",
    });
    expect(t!.starterPrompt).toMatch(/^\/concept-02-lam-phat-long .*thư mục:$/);
    expect(TemplateInfoSchema.safeParse(t).success).toBe(true);
  });

  it("needs Resolve when the badge says so", () => {
    expect(templateFromSkill("x", { conceptJson: concept({ badge: "Resolve Native" }) })!.needsResolve).toBe(true);
    expect(templateFromSkill("x", { conceptJson: concept({ badge: "DaVinci Resolve" }) })!.needsResolve).toBe(true);
  });

  it("skips a disabled concept", () => {
    expect(templateFromSkill("x", { conceptJson: concept({ enabled: false }) })).toBeNull();
  });

  it("falls back to SKILL.md frontmatter", () => {
    const description = "Dựng và xuất thẳng video dọc 9:16 60fps phong cách 2D Neon Stickman & Infographic Motion Explainer kết hợp trám Footage Sách/Sản phẩm thực tế Full màn hình cho người xem";
    const skillMd = `---\nname: video-ai-animation-dang-02\ndescription: "${description}"\n---\n\n# Tiêu đề\n`;
    const t = templateFromSkill("video-ai-animation-dang-02", { skillMd });
    expect(t).toMatchObject({
      id: "video-ai-animation-dang-02",
      name: "video-ai-animation-dang-02",
      starterPrompt: "/video-ai-animation-dang-02",
      input: "script",
      needsResolve: false,
      order: 1000,
      version: "",
      badge: "",
    });
    expect(t!.subtitle.endsWith("…")).toBe(true);
    expect(t!.subtitle.length).toBeLessThanOrEqual(141);
    expect(description.startsWith(t!.subtitle.slice(0, -1))).toBe(true);
    expect(t!.subtitle.slice(0, -1).endsWith(" ")).toBe(false);
  });

  it("uses SKILL.md when concept.json is broken, and nothing when neither is usable", () => {
    expect(templateFromSkill("a", { conceptJson: "{oops", skillMd: "---\nname: a\ndescription: Mô tả\n---\n" })).toMatchObject({ id: "a", subtitle: "Mô tả" });
    expect(templateFromSkill("a", {})).toBeNull();
    expect(templateFromSkill("a", { skillMd: "# no frontmatter" })).toBeNull();
  });
});

describe("sortTemplates", () => {
  it("orders by order, then name", () => {
    const a = templateFromSkill("b", { skillMd: "---\nname: b\ndescription: x\n---" })!;
    const b = templateFromSkill("a", { skillMd: "---\nname: a\ndescription: x\n---" })!;
    const c = templateFromSkill("c", { conceptJson: concept02 })!;
    expect(sortTemplates([a, b, c]).map((t) => t.id)).toEqual(["concept-02-lam-phat-long", "a", "b"]);
  });
});
