// Pure text side of the brand hand-off, so the runner can use it without the database.

export type BrandFontLink = { ten: string; link: string };
export type BrandHandoff = {
  ten: string;
  mau_chinh: string;
  mau_nhan: string;
  mau_chu: string;
  font_tieu_de: BrandFontLink;
  font_noi_dung: BrandFontLink;
  logo: string | null;
};

/** Vietnamese paragraph telling Claude how to use the kit. */
export function brandPromptBlock(b: BrandHandoff): string {
  return [
    `Thương hiệu: ${b.ten}`,
    b.logo
      ? `- Logo (tải về từ link, hết hạn sau 1 giờ): ${b.logo}. Luôn đặt logo này lên video.`
      : "- Thương hiệu này chưa có logo.",
    `- Màu chính ${b.mau_chinh}, màu nhấn ${b.mau_nhan}, màu chữ ${b.mau_chu}.`,
    `- Font tiêu đề: ${b.font_tieu_de.ten} (${b.font_tieu_de.link}). Font nội dung: ${b.font_noi_dung.ten} (${b.font_noi_dung.link}).`,
    "Chỉ dùng màu và font này ở những chỗ mẫu không tự quy định kiểu riêng; nếu mẫu đã cố định màu hoặc font thì giữ nguyên của mẫu.",
  ].join("\n");
}
