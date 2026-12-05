"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { OfficeRoom, OfficeSnapshot, RoomId } from "@/lib/admin/office";
import { OfficeLists } from "@/components/office/AttentionLists";
import { OfficeScene } from "@/components/office/OfficeScene";
import { roomById } from "@/components/office/layout";

const POLL_MS = 3000;
const fmt = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

/** Admin 3D office: polls the snapshot every 3 s (paused while the tab is hidden) and shows a side panel per room. */
export default function OfficeView() {
  const [snap, setSnap] = useState<OfficeSnapshot | null>(null);
  const [offline, setOffline] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [selected, setSelected] = useState<RoomId | null>(null);
  const [reset, setReset] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/office", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      setSnap(await res.json());
      setOffline(false);
    } catch {
      setOffline(true); // keep the last picture
    }
  }, []);

  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === "hidden");
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (hidden) return;
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [hidden, load]);

  return (
    <div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div className="relative isolate h-[70vh] min-w-0 overflow-hidden rounded-[14px]">
          <OfficeScene snapshot={snap} selected={selected} onSelect={setSelected} paused={hidden} resetSignal={reset} />
          <div className="absolute right-3 top-3 z-50 flex items-center gap-2">
            {offline && <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] text-danger">Mất kết nối, đang thử lại…</span>}
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setReset((n) => n + 1);
              }}
              className="rounded-full bg-card/90 px-3 py-1 text-xs font-semibold hover:text-accent"
            >
              Góc chuẩn
            </button>
          </div>
          {!snap && !offline && <p className="absolute inset-x-0 bottom-3 text-center text-xs text-muted">Đang tải dữ liệu…</p>}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {selected && snap && <RoomPanel id={selected} room={snap.rooms[selected]} onClose={() => setSelected(null)} />}
          {snap && <OfficeLists snap={snap} />}
        </div>
      </div>
    </div>
  );
}

function RoomPanel({ id, room, onClose }: { id: RoomId; room: OfficeRoom; onClose: () => void }) {
  const def = roomById(id);
  const list = (items: OfficeRoom["projects"]) =>
    items.length ? (
      <ul className="flex flex-col gap-1.5">
        {items.map((p) => (
          <li key={p.id} className="rounded-lg bg-card-2 px-2 py-1.5">
            {p.mine ? (
              <Link href={`/du-an/${p.id}`} className="block truncate text-sm font-medium underline decoration-border underline-offset-2 hover:text-accent">
                {p.title}
              </Link>
            ) : (
              <p className="truncate text-sm font-medium">{p.title}</p>
            )}
            <p className="text-[11px] text-muted">
              {p.userEmail} · {fmt(p.updatedAt)}
            </p>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-xs text-muted">Không có dự án nào.</p>
    );

  return (
    <aside className="flex max-h-[70vh] shrink-0 flex-col gap-3 overflow-y-auto panel p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-bold">
            <span aria-hidden className="size-3 rounded-full" style={{ background: def.color }} />
            {def.title}
          </h2>
          <p className="text-xs text-muted">{def.role}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-md px-2 text-sm text-muted hover:text-accent" aria-label="Đóng">
          ✕
        </button>
      </div>

      {id !== "review" && id !== "done" && (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Đang làm ({room.working.length}) · Đang chờ: {room.queued}
          </h3>
          {room.working.length ? (
            <ul className="flex flex-col gap-1.5">
              {room.working.map((j) => (
                <li key={j.jobId} className="rounded-lg border border-accent/30 bg-accent/10 px-2 py-1.5 text-sm">
                  <p className="truncate font-medium">
                    {j.sceneIndex !== null ? `Cảnh ${j.sceneIndex + 1} · ` : ""}
                    {j.projectTitle}
                  </p>
                  <p className="text-[11px] text-muted">
                    {j.userEmail} · {minutesSince(j.startedAt)} phút
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">Đang rảnh — không có job nào chạy.</p>
          )}
        </section>
      )}

      {id === "review" ? (
        <>
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Chờ duyệt ({room.projectCount})</h3>
            {list(room.projects.filter((p) => p.stage === "review"))}
          </section>
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Cần sửa ({room.changesCount ?? 0})</h3>
            {list(room.projects.filter((p) => p.stage === "changes"))}
          </section>
        </>
      ) : (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Dự án ở bước này ({room.projectCount})</h3>
          {list(room.projects)}
        </section>
      )}
    </aside>
  );
}
