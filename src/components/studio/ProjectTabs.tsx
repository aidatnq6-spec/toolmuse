"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, jsonInit } from "@/components/ui";

type Tab = { id: string; title: string };
const KEY = "muse.recentProjects";
const MAX_TABS = 8;

function readTabs(): Tab[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Tab[];
  } catch {
    return [];
  }
}

/** Top bar: Muse, tabs of recently opened projects, "+ Mới", progress counters and navigation. */
export function ProjectTabs({ project, counts }: { project: Tab; counts: { images: [number, number]; videos: [number, number] } }) {
  const router = useRouter();
  const [tabs, setTabs] = useState<Tab[]>([project]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const next = [project, ...readTabs().filter((t) => t.id !== project.id)].slice(0, MAX_TABS);
    localStorage.setItem(KEY, JSON.stringify(next));
    setTabs(next);
  }, [project.id, project.title]); // eslint-disable-line react-hooks/exhaustive-deps

  function close(id: string) {
    const next = tabs.filter((t) => t.id !== id);
    localStorage.setItem(KEY, JSON.stringify(next));
    setTabs(next);
    if (id === project.id) router.push(next[0] ? `/du-an/${next[0].id}` : "/du-an");
  }

  async function create() {
    setCreating(true);
    try {
      const { id } = await api<{ id: string }>("/api/projects", jsonInit("POST", {}));
      router.push(`/du-an/${id}`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <header className="flex items-center gap-2 border-b border-border bg-card px-3 py-1.5 text-sm">
      <Link href="/du-an" className="mr-2 text-base font-extrabold tracking-tight text-accent">
        Muse
      </Link>
      <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {tabs.map((t) => (
          <span
            key={t.id}
            className={`group flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 ${t.id === project.id ? "bg-card-2 text-foreground" : "text-muted hover:text-foreground"}`}
          >
            <Link href={`/du-an/${t.id}`} className="max-w-44 truncate">
              {t.title}
            </Link>
            <button onClick={() => close(t.id)} className="text-muted opacity-0 group-hover:opacity-100" aria-label={`Đóng ${t.title}`}>
              ×
            </button>
          </span>
        ))}
        <button onClick={create} disabled={creating} className="shrink-0 rounded-md px-2.5 py-1 font-semibold text-accent hover:bg-card-2">
          + Mới
        </button>
      </nav>
      <span className="hidden shrink-0 text-xs text-muted sm:inline" title="Ảnh · video đã xong">
        🖼 {counts.images[0]}/{counts.images[1]} · 🎬 {counts.videos[0]}/{counts.videos[1]}
      </span>
      <Link href="/video" className="hidden shrink-0 rounded-md px-2 py-1 text-muted hover:text-foreground sm:inline">
        Video
      </Link>
      <Link href="/cai-dat" className="shrink-0 rounded-md px-2 py-1 text-muted hover:text-foreground">
        Cài đặt
      </Link>
    </header>
  );
}
