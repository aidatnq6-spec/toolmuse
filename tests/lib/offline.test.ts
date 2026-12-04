import { describe, it, expect } from "vitest";
import { offlineScript, offlineCaption } from "@/lib/project/offline";
import { ProjectConfigSchema } from "@/lib/project/options";
import { parseEnv } from "@/lib/env";
import { validConfig } from "../helpers/fixtures";
import { productCtx } from "@/lib/project/product";

const config = ProjectConfigSchema.parse({ ...validConfig, productName: "Dê nỉ nhung", sceneCount: 4 });
const now = new Date("2026-12-01T10:00:00+07:00");

describe("MEDIA_MODE offline", () => {
  it("is accepted by the env schema", () => {
    const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(DATABASE_URL|MUSE_MASTER_KEY|SESSION_SECRET|S3_|GEMINI_|VIDEO_MODEL|AUDIO_MODE|SCENE_SECONDS)/.test(k)));
    expect(parseEnv({ ...base, MEDIA_MODE: "offline" }).MEDIA_MODE).toBe("offline");
  });
});

describe("offlineScript", () => {
  it("returns exactly sceneCount scenes with titles, the product name and a global style", () => {
    const s = offlineScript(config);
    expect(s.scenes).toHaveLength(4);
    expect(s.globalStyle.length).toBeGreaterThan(10);
    expect(s.scenes.every((x) => x.title && x.description && x.dialogue)).toBe(true);
    expect(s.scenes.map((x) => x.dialogue).join(" ")).toContain("Dê nỉ nhung");
  });

  it("uses regional particles (nha/nè in the South, nhé in the North, nghen in the West)", () => {
    expect(offlineScript({ ...config, region: "nam", voicePreset: "nam-nu-chuan" }).scenes.map((s) => s.dialogue).join(" ")).toMatch(/ (nha|nè)[ !?.,]/);
    expect(offlineScript({ ...config, region: "bac", voicePreset: "bac-nu-chuan" }).scenes.map((s) => s.dialogue).join(" ")).toMatch(/ nhé[ !?.,]/);
    expect(offlineScript({ ...config, region: "tay", voicePreset: "tay-nu-mocmac" }).scenes.map((s) => s.dialogue).join(" ")).toMatch(/ nghen[ !?.,]/);
  });

  it("opens with a question when the hook is cau_hoi", () => {
    expect(offlineScript({ ...config, hook: "cau_hoi" }).scenes[0].dialogue).toMatch(/\?/);
  });

  it("leaves dialogue empty when dialogue is off", () => {
    expect(offlineScript({ ...config, dialogue: false }).scenes.every((s) => s.dialogue === "")).toBe(true);
  });

  it("splits a verbatim script across the scenes without changing words", () => {
    const text = "Một hai ba. Bốn năm sáu. Bảy tám. Chín mười.";
    const s = offlineScript({ ...config, speechMode: "nguyen_van", verbatimScript: text });
    expect(s.scenes.map((x) => x.dialogue).join(" ")).toBe(text);
  });

  it("works for any scene count from 1 to 12", () => {
    for (const n of [1, 7, 12]) expect(offlineScript({ ...config, sceneCount: n }).scenes).toHaveLength(n);
  });
});

describe("offlineCaption", () => {
  it("mentions the product and gives 5–10 hashtags with the right year", () => {
    const c = offlineCaption(config, now);
    expect(c.caption).toContain("Dê nỉ nhung");
    expect(c.hashtags.length).toBeGreaterThanOrEqual(5);
    expect(c.hashtags.length).toBeLessThanOrEqual(10);
    expect(c.hashtags).toContain("#deninhung");
    expect(c.hashtags.join(" ")).toContain("2027");
  });
});

describe("offline sales project with photos but no name", () => {
  it("never leaves the product blank in the caption", () => {
    const cfg = { ...config, productName: "" };
    const { caption } = offlineCaption(cfg, now, productCtx(cfg, [{ kind: "product" }]));
    expect(caption.startsWith(" ")).toBe(false);
    expect(caption).toContain("sản phẩm trong ảnh tham chiếu");
  });
});

describe("offline without a product", () => {
  const ideaCfg = ProjectConfigSchema.parse({ ...validConfig, productName: "", templateId: "y_tuong", idea: "cô gái dắt mèo đi dạo trên bãi biển", sceneCount: 3 });
  const none = productCtx(ideaCfg, []);
  it("writes an idea script that never mentions a product", () => {
    const s = offlineScript(ideaCfg, none);
    expect(s.scenes).toHaveLength(3);
    for (const sc of s.scenes) expect(sc.description).toContain("cô gái dắt mèo đi dạo trên bãi biển");
    expect(JSON.stringify(s)).not.toMatch(/sản phẩm|giỏ hàng/i);
  });
  it("writes an idea caption with topic hashtags", () => {
    const c = offlineCaption(ideaCfg, now, none);
    expect(JSON.stringify(c)).not.toMatch(/sản phẩm|giỏ hàng/i);
    expect(c.hashtags.length).toBeGreaterThan(0);
  });
  it("adds a light shop-link line on the idea template with a product", () => {
    const soft = { ...ideaCfg, productName: "Váy hoa" };
    expect(offlineCaption(soft, now, productCtx(soft, [])).caption).toContain("link ở giỏ hàng/bio");
  });
});
