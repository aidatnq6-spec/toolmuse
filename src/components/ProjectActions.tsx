"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { ErrorText, api } from "@/components/ui";
import { Lightbox } from "@/components/studio/Lightbox";
import { forgetTab } from "@/components/studio/ProjectTabs";

const btn = "inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card-2 px-3.5 text-sm font-semibold hover:border-accent disabled:pointer-events-none disabled:opacity-40";

/** Xem (finished video), Sửa (open the project) and Xóa on a project card. */
export function ProjectActions({ id, title, videoUrl }: { id: string; title: string; videoUrl?: string }) {
  const router = useRouter();
  const [watching, setWatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function remove() {
    if (!confirm(`Xóa dự án “${title}”?\nẢnh và video của dự án cũng bị xóa, không khôi phục được.`)) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/projects/${id}`, { method: "DELETE" });
      forgetTab(id);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex gap-2">
        {videoUrl && (
          <button type="button" className={btn} onClick={() => setWatching(true)}>
            <Icon name="play" />
            Xem
          </button>
        )}
        <Link href={`/du-an/${id}`} className={btn}>
          <Icon name="edit" />
          Sửa
        </Link>
        <button type="button" className={`${btn} text-danger hover:border-danger`} disabled={busy} onClick={remove}>
          <Icon name="trash" />
          {busy ? "Đang xóa…" : "Xóa"}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
      {watching && videoUrl && <Lightbox item={{ title, src: videoUrl, kind: "video" }} onClose={() => setWatching(false)} />}
    </div>
  );
}
