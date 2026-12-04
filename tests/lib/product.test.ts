import { describe, it, expect } from "vitest";
import { hasProduct, productCtx, productLabel, promptMode, legacyCtx } from "@/lib/project/product";

const ctx = (name: string, productPhotos = false, characterPhotos = false) => ({ name, productPhotos, characterPhotos });

describe("hasProduct", () => {
  it("counts a name or a product photo as a product", () => {
    expect(hasProduct(ctx("Váy hoa"))).toBe(true);
    expect(hasProduct(ctx("", true))).toBe(true);
    expect(hasProduct(ctx(""))).toBe(false);
    expect(hasProduct(ctx("   "))).toBe(false);
  });
});

describe("productCtx", () => {
  it("reads photo kinds from assets", () => {
    expect(productCtx({ productName: "A" }, [{ kind: "character" }])).toEqual({ name: "A", productPhotos: false, characterPhotos: true });
    expect(productCtx({ productName: "" }, [{ kind: "product" }, { kind: "logo" }])).toEqual({ name: "", productPhotos: true, characterPhotos: false });
  });
  it("legacyCtx assumes both photo kinds", () => {
    expect(legacyCtx({ productName: "A" })).toEqual({ name: "A", productPhotos: true, characterPhotos: true });
  });
});

describe("productLabel", () => {
  it("uses the name, else refers to the reference photo", () => {
    expect(productLabel(ctx(" Váy hoa "))).toBe("Váy hoa");
    expect(productLabel(ctx("", true))).toBe("sản phẩm trong ảnh tham chiếu");
  });
});

describe("promptMode", () => {
  it("is sales, soft or none", () => {
    expect(promptMode("review", ctx("A"))).toBe("sales");
    expect(promptMode("y_tuong", ctx("A"))).toBe("soft");
    expect(promptMode("y_tuong", ctx(""))).toBe("none");
    expect(promptMode("review", ctx(""))).toBe("none");
  });
});
