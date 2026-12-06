/** What a "Tạo Ảnh" set is for, and its defaults. Safe to import from client components. */
export type Purpose = "post" | "ad" | "thumbnail";
export type ImageAspect = "16:9" | "9:16" | "1:1" | "4:5";
export type TextPosition = "tren" | "giua" | "duoi";

export const PURPOSES: Record<Purpose, { label: string; hint: string; aspects: ImageAspect[]; text: boolean; position: TextPosition }> = {
  post: { label: "Ảnh đăng bài", hint: "Ảnh đẹp để đăng kèm bài viết", aspects: ["4:5", "1:1"], text: false, position: "duoi" },
  ad: { label: "Ảnh quảng cáo", hint: "Làm nổi sản phẩm, có lời kêu gọi mua", aspects: ["1:1", "4:5", "9:16"], text: true, position: "tren" },
  thumbnail: { label: "Thumbnail YouTube", hint: "Bìa video YouTube, chữ lớn dễ đọc", aspects: ["16:9"], text: true, position: "giua" },
};

export const PURPOSE_LIST: Purpose[] = ["post", "ad", "thumbnail"];

/** Output pixel size per aspect. */
export const IMAGE_SIZE: Record<ImageAspect, [number, number]> = {
  "16:9": [1920, 1080],
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "4:5": [1080, 1350],
};

export const HEADLINE_MAX = 60;
export const SUBLINE_MAX = 24;
export const POSITION_LABEL: Record<TextPosition, string> = { tren: "Trên", giua: "Giữa", duoi: "Dưới" };
