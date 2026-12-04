import { describe, it, expect } from "vitest";
import { ideaConfig, ideaTitle } from "@/lib/project/idea";
import { ProjectConfigSchema } from "@/lib/project/options";

describe("ideaTitle", () => {
  it("keeps a short idea as is", () => {
    expect(ideaTitle("cô gái dắt mèo")).toBe("cô gái dắt mèo");
  });
  it("uses the first line with spaces collapsed", () => {
    expect(ideaTitle("  cô   gái\ndắt mèo")).toBe("cô gái");
  });
  it("cuts a long sentence at a word boundary", () => {
    const t = ideaTitle("cô gái hai mươi tuổi xinh đẹp dắt con mèo đi dạo trên bãi biển lúc hoàng hôn rồi ngồi xuống bãi cát ngắm sóng ".repeat(2));
    expect(t.length).toBeLessThanOrEqual(61);
    expect(t.endsWith("…")).toBe(true);
    expect(t.slice(0, -1).endsWith(" ")).toBe(false);
  });
  it("hard-cuts instead of leaving only a tiny first word", () => {
    const t = ideaTitle(`a ${"b".repeat(100)}`);
    expect(t).toHaveLength(61);
    expect(t.endsWith("…")).toBe(true);
  });
  it("hard-cuts a long word with no spaces", () => {
    const t = ideaTitle("a".repeat(120));
    expect(t).toHaveLength(61);
    expect(t.endsWith("…")).toBe(true);
  });
});

describe("ideaConfig", () => {
  it("is a valid project config on the idea template", () => {
    const c = ProjectConfigSchema.parse(ideaConfig({ idea: "x", sceneCount: 4, aspectRatio: "9:16", dialogue: false }));
    expect(c).toMatchObject({ templateId: "y_tuong", productName: "", idea: "x", sceneCount: 4, dialogue: false, videoProvider: "google", autoRetry: 0 });
  });
});
