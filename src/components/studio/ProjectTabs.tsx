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

/** Drops a deleted project from the recent tabs. */
export const forgetTab = (id: string) => localStorage.setItem(KEY, JSON.stringify(readTabs().filter((t) => t.id !== id)));

/** Project title with progress, then the recently opened projects as chips and "+ Mới". */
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
    <header className="mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-[22px] font-bold [overflow-wrap:anywhere]">{project.title}</h1>
          <p className="text-sm text-muted">
            {counts.images[1] ? `${counts.images[0]}/${counts.images[1]} ảnh · ${counts.videos[0]}/${counts.videos[1]} clip` : "Chưa có kịch bản"}
          </p>
        </div>
        <Link href="/du-an" className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:border-accent">
          Về danh sách dự án
        </Link>
      </div>
      <nav aria-label="Dự án mở gần đây" className="flex items-center gap-2 overflow-x-auto text-sm">
        {tabs.map((t) => (
          <span
            key={t.id}
            className={`flex shrink-0 items-center rounded-lg ${t.id === project.id ? "bg-accent text-accent-fg" : "bg-card text-foreground"}`}
          >
            <Link href={`/du-an/${t.id}`} aria-current={t.id === project.id ? "page" : undefined} className="max-w-44 truncate py-2 pl-3">
              {t.title}
            </Link>
            <button type="button" onClick={() => close(t.id)} className="px-2.5 py-2 opacity-70 hover:opacity-100" aria-label={`Đóng ${t.title}`}>
              ×
            </button>
          </span>
        ))}
        <button type="button" onClick={create} disabled={creating} className="shrink-0 rounded-lg px-3 py-2 font-semibold text-accent hover:bg-card">
          + Mới
        </button>
      </nav>
    </header>
  );
}
