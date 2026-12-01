import { describe, it, expect } from "vitest";
import { ProjectConfigSchema, estimateGoogleCost, getTemplate, getTemplates } from "@/lib/project/options";

const base = {
  templateId: "review",
  faceMode: "lo_mat",
  visualStyle: "Vlog thực tế",
  mood: "Vui tươi năng lượng",
  idea: "Nhân vật review sản phẩm",
  productName: "Dê nỉ nhung trang trí Tết",
  dialogue: true,
  region: "nam",
  voice: "nu",
  speechRate: 1.2,
  speechMode: "tu_nhien",
  sceneCount: 4,
};

describe("ProjectConfigSchema", () => {
  it("accepts a valid config", () => {
    expect(ProjectConfigSchema.parse(base).sceneCount).toBe(4);
  });
  it("rejects sceneCount 0 and 13", () => {
    expect(ProjectConfigSchema.safeParse({ ...base, sceneCount: 0 }).success).toBe(false);
    expect(ProjectConfigSchema.safeParse({ ...base, sceneCount: 13 }).success).toBe(false);
  });
  it("requires a verbatim script for nguyen_van", () => {
    expect(ProjectConfigSchema.safeParse({ ...base, speechMode: "nguyen_van" }).success).toBe(false);
    expect(ProjectConfigSchema.safeParse({ ...base, speechMode: "nguyen_van", verbatimScript: "  " }).success).toBe(false);
    expect(ProjectConfigSchema.safeParse({ ...base, speechMode: "nguyen_van", verbatimScript: "Xin chào" }).success).toBe(true);
  });
  it("rejects an unknown template", () => {
    expect(ProjectConfigSchema.safeParse({ ...base, templateId: "khong-co" }).success).toBe(false);
  });
});

describe("templates", () => {
  it("ships the five spec templates", () => {
    expect(getTemplates().map((t) => t.id)).toEqual(["review", "dap_hop", "truoc_sau", "ke_chuyen", "pov_dung_thu"]);
    expect(getTemplate("review")?.name).toBe("Review sản phẩm");
  });
});

describe("estimateGoogleCost", () => {
  it("multiplies scene count by SCENE_SECONDS", () => {
    expect(estimateGoogleCost(ProjectConfigSchema.parse(base)).seconds).toBe(4 * 8);
  });
});
