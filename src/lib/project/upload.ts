import sharp from "sharp";
import type { ProjectConfig } from "@/lib/project/options";
import { IDEA_TEMPLATE_ID, PRODUCT_ONLY_STYLES, hasProduct, productCtx } from "@/lib/project/product";

export type UploadFile = { name: string; mime: string; size: number; bytes: Buffer };
export type UploadCheck = { ok: true; mime: string } | { ok: false; message: string };

const MB = 1024 * 1024;
const ascii = (b: Buffer, start: number, end: number) => b.subarray(start, end).toString("latin1");

function sniffImage(b: Buffer): "image/jpeg" | "image/png" | "image/webp" | "heic" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp" && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif)$/.test(ascii(b, 8, 12))) return "heic";
  return null;
}

function sniffAudio(b: Buffer): "audio/mpeg" | "audio/mp4" | "audio/wav" | null {
  if (b.length >= 3 && ascii(b, 0, 3) === "ID3") return "audio/mpeg";
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return "audio/mpeg";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WAVE") return "audio/wav";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp" && /^(M4A |mp42|isom|M4B )$/.test(ascii(b, 8, 12))) return "audio/mp4";
  return null;
}

/** Character/product images: JPEG, PNG or WebP sniffed from bytes, at most 10 MB. */
export function validateUpload(file: UploadFile): UploadCheck {
  if (file.size > 10 * MB) return { ok: false, message: "Ảnh quá lớn (tối đa 10 MB)" };
  const kind = sniffImage(file.bytes);
  if (kind === "heic") return { ok: false, message: "Vui lòng chuyển ảnh sang JPG/PNG" };
  if (!kind) return { ok: false, message: "Chỉ nhận ảnh JPG, PNG hoặc WebP" };
  return { ok: true, mime: kind };
}

/** Background music: MP3, M4A or WAV sniffed from bytes, at most 15 MB. */
export function validateMusic(file: UploadFile): UploadCheck {
  if (file.size > 15 * MB) return { ok: false, message: "File nhạc quá lớn (tối đa 15 MB)" };
  const kind = sniffAudio(file.bytes);
  if (!kind) return { ok: false, message: "Chỉ nhận nhạc MP3, M4A hoặc WAV" };
  return { ok: true, mime: kind };
}

/** Sample video to study: MP4 or MOV, at most 100 MB. */
export function validateReferenceVideo(bytes: Buffer): UploadCheck {
  if (bytes.length > 100 * MB) return { ok: false, message: "Video quá lớn (tối đa 100 MB)" };
  if (bytes.length < 12 || ascii(bytes, 4, 8) !== "ftyp") return { ok: false, message: "Chỉ nhận video MP4 hoặc MOV" };
  return { ok: true, mime: "video/mp4" };
}

/** JPEG, longest side ≤ 2048px, EXIF rotation applied. */
export const normalizeImage = (bytes: Buffer): Promise<Buffer> =>
  sharp(bytes).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();

export const LIMITS = { character: 2, product: 4, music: 1, logo: 1 } as const;

/** Shop logo: PNG (keeps transparency), at most 5 MB. */
export function validateLogo(file: UploadFile): UploadCheck {
  if (file.size > 5 * MB) return { ok: false, message: "Logo quá lớn (tối đa 5 MB)" };
  if (sniffImage(file.bytes) !== "image/png") return { ok: false, message: "Logo phải là ảnh PNG (nền trong suốt)" };
  return { ok: true, mime: "image/png" };
}

/** PNG, longest side ≤ 1024px, transparency kept. */
export const normalizeLogo = (bytes: Buffer): Promise<Buffer> =>
  sharp(bytes).resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).png().toBuffer();

/**
 * Returns a Vietnamese error if inputs are not ready for scripting, else null.
 * A project needs a product (name or photo) or an idea; without a product only the idea template fits.
 */
export function checkInputs(
  config: Pick<ProjectConfig, "productName" | "idea" | "templateId"> & { visualStyle?: string },
  assets: { kind: string }[],
): string | null {
  if (hasProduct(productCtx(config, assets))) return null;
  if (config.templateId !== IDEA_TEMPLATE_ID)
    return config.idea.trim()
      ? "Mẫu kịch bản này cần tên hoặc ảnh sản phẩm — hãy chọn “Ý tưởng tự do”"
      : "Mẫu kịch bản này cần tên hoặc ảnh sản phẩm — hoặc chọn “Ý tưởng tự do” và nhập ý tưởng";
  if (!config.idea.trim()) return "Nhập ý tưởng hoặc tải ít nhất 1 ảnh sản phẩm";
  if (config.visualStyle && PRODUCT_ONLY_STYLES.includes(config.visualStyle)) return "Phong cách hình ảnh này cần sản phẩm — hãy chọn phong cách khác";
  return null;
}
