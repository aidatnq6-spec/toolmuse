"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

const LINKS: { href: string; label: string; icon: IconName; admin?: true }[] = [
  { href: "/du-an", label: "Dự án", icon: "film" },
  { href: "/video", label: "Video", icon: "play" },
  { href: "/quan-tri/van-phong", label: "Văn phòng 3D", icon: "office", admin: true },
  { href: "/cai-dat", label: "Cài đặt", icon: "tune" },
];

/** Main menu: a column on the left, or a scrolling row on small screens. */
export function NavLinks({ admin }: { admin: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Chính" className="flex gap-1 overflow-x-auto bg-nav p-2 lg:sticky lg:top-13 lg:h-[calc(100dvh-3.25rem)] lg:w-51 lg:shrink-0 lg:flex-col lg:py-3.5">
      {LINKS.filter((l) => admin || !l.admin).map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center gap-3 whitespace-nowrap rounded-lg px-3.5 text-sm font-semibold ${
              active ? "bg-nav-active text-white" : "text-nav-fg hover:text-white"
            }`}
          >
            <Icon name={l.icon} className="size-[18px]" />
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
