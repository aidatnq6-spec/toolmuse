import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { LogoutButton } from "@/components/LogoutButton";
import { isAdmin } from "@/lib/admin/access";
import { getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export async function AppShell({ children }: { children: ReactNode }) {
  const admin = isAdmin(await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value));
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
        <nav className="mx-auto flex max-w-5xl items-center gap-0.5 overflow-x-auto whitespace-nowrap px-3 py-2 text-sm sm:gap-1 sm:px-4">
          <Link href="/du-an" className="mr-auto pr-2 text-lg font-bold text-accent">
            Muse
          </Link>
          <Link href="/du-an" className="rounded-lg px-2 py-2 hover:bg-card sm:px-3">Dự án</Link>
          <Link href="/video" className="rounded-lg px-2 py-2 hover:bg-card sm:px-3">Video</Link>
          {admin && <Link href="/quan-tri/van-phong" className="rounded-lg px-2 py-2 text-accent hover:bg-card sm:px-3">Văn phòng</Link>}
          <Link href="/cai-dat" className="rounded-lg px-2 py-2 hover:bg-card sm:px-3">Cài đặt</Link>
          <LogoutButton />
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-xs text-muted">
        Hãy gắn nhãn nội dung AI khi đăng TikTok. Không dùng hình người thật khi chưa được phép.
      </footer>
    </div>
  );
}
