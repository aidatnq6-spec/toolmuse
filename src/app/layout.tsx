import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const beVietnam = localFont({
  src: [
    { path: "../../assets/fonts/BeVietnamPro-Regular.ttf", weight: "400" },
    { path: "../../assets/fonts/BeVietnamPro-Bold.ttf", weight: "700" },
  ],
  variable: "--font-be-vietnam",
});

export const metadata: Metadata = {
  title: "Muse — Video AI review sản phẩm",
  description: "Tạo video review sản phẩm bằng AI từ ảnh nhân vật và ảnh sản phẩm.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // Tiện ích trình duyệt (vd. ColorZilla thêm cz-shortcut-listen) sửa thuộc tính html/body
    // trước khi React hydrate; chỉ bỏ cảnh báo thuộc tính ở đúng hai thẻ này.
    <html lang="vi" className={beVietnam.variable} suppressHydrationWarning>
      <body className="antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
