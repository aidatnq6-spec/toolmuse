import { describe, it, expect } from "vitest";
import { HOOKS, MOODS, ProjectConfigDraftSchema, ProjectConfigSchema, VISUAL_STYLES, VOICE_PRESETS, estimateVideoCost, getTemplate, getTemplates } from "@/lib/project/options";

const base = {
  templateId: "review",
  faceMode: "lo_mat",
  visualStyle: "Vlog thực tế",
  mood: "Vui tươi, năng lượng",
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
  it("accepts an empty product name", () => {
    expect(ProjectConfigSchema.parse({ ...base, productName: "" }).productName).toBe("");
  });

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
  it("ships the five spec templates plus the idea template", () => {
    expect(getTemplates().map((t) => t.id)).toEqual(["review", "dap_hop", "truoc_sau", "ke_chuyen", "pov_dung_thu", "y_tuong"]);
    expect(getTemplate("y_tuong")?.name).toBe("Ý tưởng tự do");
    expect(getTemplate("review")?.name).toBe("Review sản phẩm");
  });
});

describe("estimateVideoCost", () => {
  it("multiplies scene count by SCENE_SECONDS", () => {
    expect(estimateVideoCost(ProjectConfigSchema.parse(base)).seconds).toBe(4 * 8);
  });
});

describe("config v2", () => {
  const v1 = { ...base, voice: "nu", region: "nam", visualStyle: "Studio", mood: "Nhẹ nhàng" };

  it("upgrades a v1 config with defaults", () => {
    expect(ProjectConfigSchema.parse(v1)).toMatchObject({
      voicePreset: "nam-nu-chuan",
      visualStyle: "Vlog thực tế",
      mood: "Tự nhiên, điềm đạm",
      hook: "auto",
      aspectRatio: "9:16",
      autoRetry: 0,
    });
  });

  it("maps v1 western-region voices to their presets", () => {
    expect(ProjectConfigSchema.parse({ ...v1, region: "tay", voice: "nam" }).voicePreset).toBe("tay-nam-chanchat");
  });

  it("derives voice gender from the preset", () => {
    expect(ProjectConfigSchema.parse({ ...base, voicePreset: "nam-nam-nangdong" }).voice).toBe("nam");
  });

  it("rejects a preset from another region", () => {
    expect(ProjectConfigSchema.safeParse({ ...base, region: "nam", voicePreset: "bac-nu-chuan" }).success).toBe(false);
  });

  it("offers nine voice presets and the spec's style/mood/hook lists", () => {
    expect(VOICE_PRESETS.map((v) => v.label)).toEqual([
      "Nữ Hà Nội (Chuẩn)", "Nữ Hà Nội (Ngọt ngào)", "Nam Hà Nội (Chuẩn)",
      "Nữ Sài Gòn (Chuẩn)", "Nữ Sài Gòn (Trẻ trung)", "Nam Sài Gòn (Chuẩn)", "Nam Sài Gòn (Năng động)",
      "Nữ miền Tây (Mộc mạc)", "Nam miền Tây (Chân chất)",
    ]);
    expect(VISUAL_STYLES).toEqual(["Vlog thực tế", "Điện ảnh", "Studio sản phẩm", "Livestream bán hàng", "Hoài cổ 90s"]);
    expect(MOODS).toEqual(["Tự nhiên, điềm đạm", "Vui tươi, năng lượng", "Sang trọng", "Hài hước"]);
    expect(Object.values(HOOKS)).toEqual(["Tự chọn (AI quyết định)", "Câu hỏi gây tò mò", "Phản ứng bất ngờ", "Nêu vấn đề", "Giá sốc/ưu đãi"]);
  });

  it("accepts lồng tiếng, 16:9 and auto-retry 2; rejects auto-retry 3", () => {
    expect(ProjectConfigSchema.parse({ ...base, speechMode: "long_tieng", aspectRatio: "16:9", autoRetry: 2 })).toMatchObject({ speechMode: "long_tieng", aspectRatio: "16:9", autoRetry: 2 });
    expect(ProjectConfigSchema.safeParse({ ...base, autoRetry: 3 }).success).toBe(false);
  });

  it("draft schema accepts a partial config", () => {
    expect(ProjectConfigDraftSchema.parse({ productName: "A" })).toEqual({ productName: "A" });
  });
});
