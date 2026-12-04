import type { ProjectConfig } from "@/lib/project/options";

/** What the prompts know about the product: its name and which reference photos exist. */
export type ProductCtx = { name: string; productPhotos: boolean; characterPhotos: boolean };

/** Template that writes for views first; the only one allowed without a product. */
export const IDEA_TEMPLATE_ID = "y_tuong";

/** Visual styles that are about showing a product; not offered without one. */
export const PRODUCT_ONLY_STYLES: readonly string[] = ["Studio sản phẩm", "Livestream bán hàng"];

/** sales: product + sales template (old text); soft: idea template with a product; none: no product. */
export type PromptMode = "sales" | "soft" | "none";

export const productCtx = (config: Pick<ProjectConfig, "productName">, assets: { kind: string }[]): ProductCtx => ({
  name: config.productName,
  productPhotos: assets.some((a) => a.kind === "product"),
  characterPhotos: assets.some((a) => a.kind === "character"),
});

/** The context every builder assumed before products became optional. */
export const legacyCtx = (config: Pick<ProjectConfig, "productName">): ProductCtx => ({
  name: config.productName,
  productPhotos: true,
  characterPhotos: true,
});

/** A product is a non-empty name or at least one product photo. */
export const hasProduct = (p: ProductCtx): boolean => !!p.name.trim() || p.productPhotos;

export const productLabel = (p: ProductCtx): string => p.name.trim() || "sản phẩm trong ảnh tham chiếu";

export function promptMode(templateId: string, p: ProductCtx): PromptMode {
  if (!hasProduct(p)) return "none";
  return templateId === IDEA_TEMPLATE_ID ? "soft" : "sales";
}
