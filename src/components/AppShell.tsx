import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { LogoutButton } from "@/components/LogoutButton";
import { NavLinks } from "@/components/NavLinks";
import { isAdmin } from "@/lib/admin/access";
import { userAttention } from "@/lib/admin/office";
import { getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { reviewCount } from "@/lib/billing/admin";
import { libraryAccess } from "@/lib/billing/entitlements";
import { renewReminder } from "@/lib/billing/labels";
import { env } from "@/lib/env";

export async function AppShell({ children }: { children: ReactNode }) {
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  const attention = user ? (await userAttention(user.id)).length : 0;
  const admin = isAdmin(user);
  const review = admin ? await reviewCount() : 0;
  const reminder = user ? renewReminder(await libraryAccess(user)) : null;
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
      {reminder && (
        <div role="status" className="flex items-center justify-center gap-3 bg-warn-soft px-3 py-1.5 text-sm">
          <span>{reminder}</span>
          <Link href="/cai-dat#thue-bao" className="font-semibold underline">
            Gia hạn
          </Link>
        </div>
      )}
      <div className="lg:flex">
        <NavLinks admin={admin} attention={attention} review={review} />
        <div className="min-w-0 flex-1 p-4 lg:p-6">
          <main>{children}</main>
        </div>
      </div>
    </div>
  );
}
