"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

const LINKS: { href: string; label: string; icon: IconName; admin?: true }[] = [
  { href: "/tao-video", label: "Tạo Video", icon: "plus" },
  { href: "/tao-anh", label: "Tạo Ảnh", icon: "plus" },
  { href: "/du-an", label: "Dự án", icon: "grid" },
  { href: "/video", label: "Video", icon: "play" },
  { href: "/anh", label: "Ảnh", icon: "image" },
  { href: "/quan-tri/van-phong", label: "Văn phòng 3D", icon: "office", admin: true },
  { href: "/quan-tri/mau-dung", label: "Mẫu dựng", icon: "grid", admin: true },
  { href: "/quan-tri/thue-bao", label: "Thuê bao", icon: "tune", admin: true },
  { href: "/cai-dat", label: "Cài đặt", icon: "tune" },
];

/**
 * Main menu: a column on the left, or a scrolling row on small screens. "Dự án" shows how many videos need the user;
 * "Thuê bao" (admins) how many payments wait for a human.
 */
export function NavLinks({ admin, attention, review = 0 }: { admin: boolean; attention: number; review?: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Chính" className="flex gap-1 overflow-x-auto bg-nav p-2 lg:sticky lg:top-13 lg:h-[calc(100dvh-3.25rem)] lg:w-51 lg:shrink-0 lg:flex-col lg:py-3.5">
      {LINKS.filter((l) => admin || !l.admin).map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        const count = l.href === "/du-an" ? attention : l.href === "/quan-tri/thue-bao" ? review : 0;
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
            <span className="mr-auto">{l.label}</span>
            {count > 0 && (
              <span aria-label={`${count} việc cần xử lý`} className="rounded-full bg-brand px-1.75 text-[11px] font-bold text-foreground">
                {count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
