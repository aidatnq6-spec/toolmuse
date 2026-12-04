import Link from "next/link";
import type { AttentionItem } from "@/lib/admin/office";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** What needs a person right now, above the 3D scene: failures first, then videos waiting for sign-off. */
export function AttentionBar({ items }: { items: AttentionItem[] }) {
  const errors = items.filter((i) => i.kind === "error");
  const reviews = items.filter((i) => i.kind === "review");
  return (
    <section aria-label="Cần xử lý" className="rounded-xl border border-border bg-card p-3">
      <h2 className="flex flex-wrap items-center gap-2 text-sm font-bold">
        Cần xử lý
        {errors.length > 0 && <span className="rounded-full bg-red-400/15 px-2 py-0.5 text-[11px] text-red-300">Lỗi: {errors.length}</span>}
        {reviews.length > 0 && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] text-accent">Chờ duyệt: {reviews.length}</span>}
      </h2>
      {items.length === 0 ? (
        <p className="mt-1 text-sm text-muted">Không có video nào lỗi hay chờ duyệt</p>
      ) : (
        <ul className="mt-2 flex max-h-52 flex-col gap-1.5 overflow-y-auto">
          {items.map((i) => (
            <Row key={i.projectId} item={i} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Row({ item: i }: { item: AttentionItem }) {
  const error = i.kind === "error";
  const detail = error
    ? `${i.sceneIndex === null ? "" : `Cảnh ${i.sceneIndex + 1}: `}${i.message}${i.more ? ` (+${i.more} lỗi khác)` : ""} · ${fmt(i.at)}`
    : `Chờ duyệt · ghép xong ${fmt(i.at)}`;
  return (
    <li className="flex items-center gap-3 rounded-lg bg-card-2 px-3 py-1.5">
      <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${error ? "bg-red-400" : "bg-accent"}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{i.title}</p>
        <p className={`text-xs ${error ? "text-red-300" : "text-muted"}`}>{detail}</p>
      </div>
      {i.mine ? (
        <Link href={`/du-an/${i.projectId}`} className="shrink-0 rounded-lg border border-border px-3 py-1 text-xs font-semibold hover:border-accent hover:text-accent">
          Mở
        </Link>
      ) : (
        <span className="shrink-0 text-[11px] text-muted">{i.userEmail}</span>
      )}
    </li>
  );
}
