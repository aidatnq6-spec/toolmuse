"use client";
import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      className="min-h-11 rounded-lg px-3.5 text-sm font-semibold text-nav-fg hover:text-white"
      onClick={async () => {
        await fetch("/api/auth/dang-xuat", { method: "POST" });
        router.push("/dang-nhap");
      }}
    >
      Đăng xuất
    </button>
  );
}
