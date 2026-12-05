import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { LogoutButton } from "@/components/LogoutButton";
import { NavLinks } from "@/components/NavLinks";
import { isAdmin } from "@/lib/admin/access";
import { getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";

export async function AppShell({ children }: { children: ReactNode }) {
  const admin = isAdmin(await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value));
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 flex h-13 items-center gap-3 bg-accent px-3 text-accent-fg">
        <Link href="/du-an" className="mr-auto flex items-center gap-3 text-base font-bold">
          <span aria-hidden className="flex size-9 items-center justify-center rounded-lg bg-brand text-lg text-foreground">M</span>
          Muse
        </Link>
        {env.MEDIA_MODE !== "google" && <span className="rounded-lg bg-nav-active px-3 py-1 text-xs font-semibold">Chế độ thử</span>}
        <LogoutButton />
      </header>
      <div className="lg:flex">
        <NavLinks admin={admin} />
        <div className="min-w-0 flex-1 p-4 lg:p-6">
          <main>{children}</main>
          <footer className="pt-8 text-xs text-muted">
            Hãy gắn nhãn nội dung AI khi đăng TikTok. Không dùng hình người thật khi chưa được phép.
          </footer>
        </div>
      </div>
    </div>
  );
}
