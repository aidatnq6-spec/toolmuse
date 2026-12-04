import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { validateUpload, validateMusic, normalizeImage, checkInputs } from "@/lib/project/upload";

const png = () => sharp({ create: { width: 3000, height: 1000, channels: 3, background: "#f00" } }).png().toBuffer();
const file = (bytes: Buffer, name = "a.jpg", mime = "image/jpeg") => ({ name, mime, size: bytes.length, bytes });

describe("validateUpload", () => {
  it("accepts a real PNG regardless of name", async () => {
    expect(validateUpload(file(await png(), "x.txt", "text/plain"))).toEqual({ ok: true, mime: "image/png" });
  });
  it("rejects PDF bytes renamed to .jpg", () => {
    const pdf = Buffer.from("%PDF-1.7\n...");
    expect(validateUpload(file(pdf)).ok).toBe(false);
  });
  it("rejects files over 10 MB", async () => {
    const big = Buffer.concat([await png(), Buffer.alloc(10 * 1024 * 1024)]);
    expect(validateUpload(file(big))).toEqual({ ok: false, message: "Ảnh quá lớn (tối đa 10 MB)" });
  });
  it("rejects HEIC with a conversion hint", () => {
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(32)]);
    expect(validateUpload(file(heic, "IMG_1.HEIC"))).toEqual({ ok: false, message: "Vui lòng chuyển ảnh sang JPG/PNG" });
  });
});

describe("validateMusic", () => {
  it("accepts MP3 with ID3 header and rejects images", async () => {
    expect(validateMusic(file(Buffer.concat([Buffer.from("ID3"), Buffer.alloc(100)]), "a.mp3")).ok).toBe(true);
    expect(validateMusic(file(await png(), "a.mp3")).ok).toBe(false);
  });
});

describe("normalizeImage", () => {
  it("converts to JPEG no larger than 2048px", async () => {
    const out = await normalizeImage(await png());
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(Math.max(meta.width!, meta.height!)).toBe(2048);
  });
});

describe("checkInputs", () => {
  const c = (productName: string, idea: string, templateId = "review") => ({ productName, idea, templateId });
  it("needs an idea or a product", () => {
    expect(checkInputs(c("", "", "y_tuong"), [{ kind: "character" }])).toBe("Nhập ý tưởng hoặc tải ít nhất 1 ảnh sản phẩm");
    expect(checkInputs(c("", ""), [{ kind: "character" }])).toBe("Mẫu kịch bản này cần tên hoặc ảnh sản phẩm — hoặc chọn “Ý tưởng tự do” và nhập ý tưởng");
    expect(checkInputs(c("", ""), [{ kind: "product" }])).toBeNull();
    expect(checkInputs(c("Váy", ""), [])).toBeNull();
  });
  it("refuses the product-only visual styles without a product", () => {
    const cfg = { productName: "", idea: "mèo", templateId: "y_tuong" };
    expect(checkInputs({ ...cfg, visualStyle: "Studio sản phẩm" }, [])).toBe("Phong cách hình ảnh này cần sản phẩm — hãy chọn phong cách khác");
    expect(checkInputs({ ...cfg, visualStyle: "Livestream bán hàng" }, [])).toBe("Phong cách hình ảnh này cần sản phẩm — hãy chọn phong cách khác");
    expect(checkInputs({ ...cfg, visualStyle: "Vlog thực tế" }, [])).toBeNull();
    expect(checkInputs({ ...cfg, productName: "Váy", visualStyle: "Studio sản phẩm" }, [])).toBeNull();
  });
  it("allows an idea without a product only on the idea template", () => {
    expect(checkInputs(c("", "cô gái dắt mèo", "y_tuong"), [])).toBeNull();
    expect(checkInputs(c("", "cô gái dắt mèo", "review"), [])).toBe("Mẫu kịch bản này cần tên hoặc ảnh sản phẩm — hãy chọn “Ý tưởng tự do”");
  });
});
