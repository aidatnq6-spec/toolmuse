"use client";
import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      className="rounded-lg px-2 py-2 text-muted hover:bg-card sm:px-3"
      onClick={async () => {
        await fetch("/api/auth/dang-xuat", { method: "POST" });
        router.push("/dang-nhap");
      }}
    >
      Đăng xuất
    </button>
  );
}
