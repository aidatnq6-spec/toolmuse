import Link from "next/link";
import type { AttentionItem, OfficeSnapshot } from "@/lib/admin/office";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

type Row = { projectId: string; title: string; detail: string; error?: boolean; mine: boolean; userEmail: string };

const toRow = (i: AttentionItem): Row => ({
  ...i,
  error: i.kind === "error",
  detail:
    i.kind === "error"
      ? `${i.sceneIndex === null ? "" : `Cảnh ${i.sceneIndex + 1}: `}${i.message}${i.more ? ` (+${i.more} lỗi khác)` : ""} · ${fmt(i.at)}`
      : `Chờ duyệt · ghép xong ${fmt(i.at)}`,
});

/** What needs a person right now: failures first, then videos waiting for sign-off. */
export const AttentionCard = ({ items }: { items: AttentionItem[] }) => (
  <ListCard title="Cần xử lý" tone="warn" rows={items.map(toRow)} empty="Không có video nào lỗi hay chờ duyệt" />
);

const BUSY_ROOMS = ["render", "video", "image", "script"] as const;

/** The office's right column: failing, waiting for sign-off, in progress. */
export function OfficeLists({ snap }: { snap: OfficeSnapshot }) {
  const listed = new Set(snap.attention.map((i) => i.projectId));
  const busy = BUSY_ROOMS.flatMap((r) => snap.rooms[r].projects).filter((p) => !listed.has(p.id));
  return (
    <>
      <ListCard title="Đang lỗi" tone="danger" rows={snap.attention.filter((i) => i.kind === "error").map(toRow)} empty="Không có video nào lỗi" />
      <ListCard title="Chờ duyệt" tone="warn" rows={snap.attention.filter((i) => i.kind === "review").map(toRow)} empty="Không có video nào chờ duyệt" />
      <ListCard
        title="Đang làm"
        tone="info"
        rows={busy.map((p) => ({
          projectId: p.id,
          title: p.title,
          detail: p.stage === "script" ? "Đang lập kịch bản" : `Xong ${p.scenesDone}/${p.scenesTotal} ${p.stage === "image" ? "ảnh" : "clip"}`,
          mine: p.mine,
          userEmail: p.userEmail,
        }))}
        empty="Không có video nào đang làm"
      />
    </>
  );
}

const TONE = { warn: "bg-warn-soft text-warn", danger: "bg-danger-soft text-danger", info: "bg-accent/10 text-accent" };

function ListCard({ title, tone, rows, empty }: { title: string; tone: keyof typeof TONE; rows: Row[]; empty: string }) {
  return (
    <section aria-label={title} className="panel p-5">
      <h2 className="flex items-center justify-between text-base font-bold">
        {title}
        {rows.length > 0 && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[tone]}`}>{rows.length}</span>}
      </h2>
      {rows.length === 0 ? (
        <p className="mt-1 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 max-h-80 divide-y divide-border overflow-y-auto border-t border-border">
          {rows.map((r) => (
            <li key={r.projectId} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{r.title}</p>
                <p className={`text-xs [overflow-wrap:anywhere] ${r.error ? "text-danger" : "text-muted"}`}>{r.detail}</p>
              </div>
              {r.mine ? (
                <Link href={`/du-an/${r.projectId}`} className="inline-flex min-h-10 shrink-0 items-center rounded-lg border border-border bg-card-2 px-4 text-sm font-semibold hover:border-accent">
                  Mở
                </Link>
              ) : (
                <span className="shrink-0 text-[11px] text-muted">{r.userEmail}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
