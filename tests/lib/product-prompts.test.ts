import { describe, it, expect } from "vitest";
import { buildImagePrompt, buildScriptPrompt, buildVideoPrompt } from "@/lib/project/prompts";
import { buildFlowImagePrompt, buildFlowPrompt, joinFlowPrompts } from "@/lib/project/flow";
import { ProjectConfigSchema, getTemplate } from "@/lib/project/options";
import { productCtx } from "@/lib/project/product";

const config = ProjectConfigSchema.parse({
  templateId: "review", faceMode: "lo_mat", visualStyle: "Vlog thực tế", mood: "Vui tươi, năng lượng", idea: "Treo ở cửa nhà",
  productName: "Dê nỉ", dialogue: true, region: "nam", voice: "nu", speechRate: 1, speechMode: "tu_nhien", sceneCount: 4, hook: "gia_soc",
});
const template = getTemplate("review")!;
const scene = { description: "cô gái cầm dê nỉ", camera: "cận", action: "giơ lên", dialogue: "Đẹp quá nè" };
const now = new Date("2026-12-01T10:00:00+07:00");
const both = productCtx(config, [{ kind: "product" }, { kind: "character" }]);
const productOnly = productCtx(config, [{ kind: "product" }]);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = (f: (...a: any[]) => string, ...a: unknown[]) => f(...a);

describe("product projects on a sales template keep the exact old prompts", () => {
  it("script", () => {
    const legacy = buildScriptPrompt(config, template, now);
    expect(legacy).toMatchInlineSnapshot(`
      "Bạn là biên kịch video ngắn bán hàng trên TikTok tại Việt Nam.
      Hôm nay là 01/12/2026, Tết sắp tới là Tết 2027. Nếu nhắc tới năm thì dùng đúng năm này, không dùng năm đã qua.
      Viết kịch bản gồm đúng 4 cảnh, mỗi cảnh dài 8 giây, video dọc 9:16.
      Kiểu video: Review sản phẩm. Mở đầu gây chú ý trong 2 giây, giới thiệu sản phẩm, nêu 2–3 điểm nổi bật nhìn thấy được, kết bằng lời kêu gọi mua hàng.
      Sản phẩm: Dê nỉ.
      Ý tưởng của người bán: Treo ở cửa nhà
      Nhân vật lộ mặt, nói trực tiếp vào camera.
      Phong cách hình ảnh: Vlog thực tế. Biểu cảm, thần thái: Vui tươi, năng lượng.
      Ảnh đính kèm: ảnh nhân vật (nếu có) rồi ảnh sản phẩm. Giữ nguyên nhân vật, bối cảnh, sản phẩm. Không tự ý thay đổi. Không làm biến dạng.
      Cảnh 1 mở đầu kiểu: Giá sốc/ưu đãi.
      Tự viết lời thoại tiếng Việt tự nhiên, đời thường, giọng nữ giọng miền Nam (Sài Gòn) – Nữ Sài Gòn (Chuẩn): tự nhiên, thân thiện, dễ nghe, dùng từ ngữ địa phương phù hợp. Mỗi cảnh tối đa 24 âm tiết.
      Trả về JSON gồm: globalStyle (1–3 câu mô tả phong cách chung: ánh sáng, màu sắc, bối cảnh, trang phục, dùng cho mọi cảnh) và scenes. Mỗi cảnh gồm: title (tiêu đề ngắn, tối đa 8 chữ), description (mô tả hình ảnh chi tiết để tạo ảnh), camera (góc máy), action (hành động trong cảnh), dialogue (lời thoại tiếng Việt). Chỉ trả về JSON."
    `);
    expect(call(buildScriptPrompt, config, template, now, both)).toBe(legacy);
    expect(call(buildScriptPrompt, config, template, now, productOnly)).toBe(legacy);
  });
  it("image", () => {
    const legacy = buildImagePrompt(scene, config, "nắng sớm");
    expect(legacy).toMatchInlineSnapshot(`
      "Tạo một ảnh chụp chân thực, khung dọc 9:16, dùng đúng nhân vật và sản phẩm trong ảnh tham chiếu.
      Phong cách chung: nắng sớm
      Cảnh: cô gái cầm dê nỉ
      Góc máy: cận. Hành động: giơ lên.
      Nhân vật lộ mặt, nhìn vào camera.
      Phong cách hình ảnh: Vlog thực tế. Biểu cảm, thần thái: Vui tươi, năng lượng.
      Sản phẩm: Dê nỉ. Giữ nguyên nhân vật, bối cảnh, sản phẩm. Không tự ý thay đổi. Không làm biến dạng.
      Không chèn chữ, logo hay watermark vào ảnh."
    `);
    expect(call(buildImagePrompt, scene, config, "nắng sớm", both)).toBe(legacy);
    expect(call(buildImagePrompt, scene, config, "nắng sớm", productOnly)).toBe(legacy);
  });
  it("video", () => {
    const legacy = buildVideoPrompt(scene, config, "veo", "nắng sớm");
    expect(legacy).toMatchInlineSnapshot(`
      "Video dọc 9:16 bắt đầu từ ảnh đã cho. cô gái cầm dê nỉ
      Phong cách chung: nắng sớm
      Hành động: giơ lên. Góc máy: cận.
      Phong cách: Vlog thực tế. Thần thái: Vui tươi, năng lượng.
      Nhân vật nói bằng tiếng Việt, giọng nữ giọng miền Nam (Sài Gòn) – Nữ Sài Gòn (Chuẩn): tự nhiên, thân thiện, dễ nghe, tốc độ tự nhiên, khẩu hình khớp lời: "Đẹp quá nè"
      Giữ nguyên nhân vật, bối cảnh, sản phẩm. Không tự ý thay đổi. Không làm biến dạng. Không chèn chữ hay phụ đề vào video."
    `);
    expect(call(buildVideoPrompt, scene, config, "veo", "nắng sớm", both)).toBe(legacy);
  });
  it("flow", () => {
    const legacy = buildFlowPrompt(scene, config, "nắng sớm", 8);
    expect(legacy).toMatchInlineSnapshot(`
      "Video khung dọc 9:16, dài 8 giây, chân thực.
      Phong cách chung: nắng sớm
      Cảnh: cô gái cầm dê nỉ
      Hành động: giơ lên. Góc máy: cận.
      Phong cách hình ảnh: Vlog thực tế. Thần thái: Vui tươi, năng lượng. Sản phẩm: Dê nỉ.
      Nhân vật nói tiếng Việt, giọng nữ giọng miền Nam (Sài Gòn) – Nữ Sài Gòn (Chuẩn): tự nhiên, thân thiện, dễ nghe, khẩu hình khớp lời: "Đẹp quá nè"
      Giữ nguyên nhân vật, bối cảnh, sản phẩm. Không tự ý thay đổi. Không làm biến dạng. Không chèn chữ hay phụ đề vào video."
    `);
    expect(call(buildFlowPrompt, scene, config, "nắng sớm", 8, both)).toBe(legacy);
  });
});

const idea = getTemplate("y_tuong")!;
const noneCfg = { ...config, productName: "", templateId: "y_tuong", idea: "cô gái dắt mèo đi dạo trên bãi biển" };
const none = productCtx(noneCfg, []);

describe("idea projects without a product", () => {
  it("never mention a product in any prompt", () => {
    const prompts = [
      buildScriptPrompt(noneCfg, idea, now, none),
      buildImagePrompt(scene, noneCfg, "nắng sớm", none),
      buildVideoPrompt(scene, noneCfg, "veo", "nắng sớm", none),
      buildFlowPrompt(scene, noneCfg, "nắng sớm", 8, none),
      buildFlowImagePrompt(scene, noneCfg, "nắng sớm", none),
    ];
    for (const p of prompts) expect(p).not.toMatch(/sản phẩm/i);
  });
  it("writes for views from the idea", () => {
    const p = buildScriptPrompt(noneCfg, idea, now, none);
    expect(p).toContain("lấy lượt xem");
    expect(p).toContain("Ý tưởng: cô gái dắt mèo đi dạo trên bãi biển");
    expect(p).not.toContain("Ý tưởng của người bán");
    expect(p).not.toContain("Giá sốc");
  });
  it("asks globalStyle to pin down the character when there is no character photo", () => {
    expect(buildScriptPrompt(noneCfg, idea, now, none)).toContain("tuổi, dáng, tóc, trang phục");
    expect(buildImagePrompt(scene, noneCfg, "", none)).not.toContain("ảnh tham chiếu");
  });
  it("refers to the character photo when there is one", () => {
    const withChar = productCtx(noneCfg, [{ kind: "character" }]);
    expect(buildImagePrompt(scene, noneCfg, "", withChar)).toContain("dùng đúng nhân vật trong ảnh tham chiếu.");
  });
});

describe("idea template with a product (soft sell)", () => {
  it("lets the product appear naturally without selling", () => {
    const softCfg = { ...noneCfg, productName: "Váy hoa" };
    const p = buildScriptPrompt(softCfg, idea, now, productCtx(softCfg, []));
    expect(p).toContain("Váy hoa");
    expect(p).toContain("xuất hiện tự nhiên");
    expect(p).not.toContain("bán hàng");
  });
});

describe("partial product information", () => {
  it("refers to the photo when the product has no name", () => {
    const cfg = { ...config, productName: "" };
    const p = productCtx(cfg, [{ kind: "product" }]);
    expect(buildScriptPrompt(cfg, template, now, p)).toContain("Sản phẩm: sản phẩm trong ảnh tham chiếu.");
    expect(buildImagePrompt(scene, cfg, "", p)).not.toContain("Sản phẩm: .");
    expect(buildFlowPrompt(scene, cfg, "", 8, p)).not.toContain("Sản phẩm: .");
  });
  it("does not point at a product photo that does not exist", () => {
    const p = productCtx(config, [{ kind: "character" }]);
    const img = buildImagePrompt(scene, config, "", p);
    expect(img).not.toContain("sản phẩm trong ảnh tham chiếu");
    expect(img).toContain("dùng đúng nhân vật trong ảnh tham chiếu.");
    expect(img).toContain("Sản phẩm: Dê nỉ.");
  });
});

describe("script attach line", () => {
  it("only lists the photos that are really attached", () => {
    const nameOnly = productCtx(config, [{ kind: "character" }]);
    const p = buildScriptPrompt(config, template, now, nameOnly);
    expect(p).toContain("Ảnh đính kèm: ảnh nhân vật. ");
    expect(p).not.toContain("rồi ảnh sản phẩm");
    expect(buildScriptPrompt(config, template, now, productCtx(config, []))).not.toContain("Ảnh đính kèm");
    const softCfg = { ...noneCfg, productName: "Váy hoa" };
    expect(buildScriptPrompt(softCfg, idea, now, productCtx(softCfg, [{ kind: "character" }]))).not.toContain("rồi ảnh sản phẩm");
  });
});

describe("joinFlowPrompts", () => {
  it("numbers blocks by position and skips missing prompts", () => {
    expect(joinFlowPrompts(["a", null, "c"])).toBe("Cảnh 1\na\n\nCảnh 3\nc");
  });
});
