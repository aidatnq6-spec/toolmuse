import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/require-user";
import { RESULT_TAB_LABEL, resultHref, resultTab, type ResultTab } from "@/lib/results";
import { AppShell } from "@/components/AppShell";
import { ImageResults } from "@/components/results/ImageResults";
import { VideoResults } from "@/components/results/VideoResults";

export const metadata = { title: "Kết quả — Muse" };

/** Everything Muse finished for the user: videos in one tab, image sets in the other. */
export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ loai?: string | string[] }> }) {
  const user = await requireUser();
  const tab = resultTab((await searchParams).loai);
  const [videos, images] = await Promise.all([
    db.render.count({ where: { status: "done", outputKey: { not: null }, project: { userId: user.id } } }),
    db.imageSet.count({ where: { userId: user.id } }),
  ]);
  const counts: Record<ResultTab, number> = { video: videos, anh: images };

  return (
    <AppShell>
      <h1 className="text-[22px] font-bold">Kết quả</h1>
      <p className="text-sm text-muted">Video và ảnh được lưu 30 ngày kể từ lần chỉnh sửa cuối, sau đó tự xóa. Hãy tải về để giữ lâu dài.</p>
      <nav aria-label="Loại kết quả" className="my-4 flex gap-1 border-b border-border">
        {(Object.keys(RESULT_TAB_LABEL) as ResultTab[]).map((t) => (
          <Link
            key={t}
            href={resultHref(t)}
            aria-current={t === tab ? "page" : undefined}
            className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
              t === tab ? "border-accent text-accent" : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {RESULT_TAB_LABEL[t]}
            <span className={`rounded-full px-1.75 text-[11px] font-bold ${t === tab ? "bg-accent text-accent-fg" : "bg-card-2"}`}>{counts[t]}</span>
          </Link>
        ))}
      </nav>
      {tab === "anh" ? <ImageResults userId={user.id} /> : <VideoResults userId={user.id} />}
    </AppShell>
  );
}
