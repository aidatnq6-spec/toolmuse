import Link from "next/link";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/auth/require-user";
import { getUserKeyLast4 } from "@/lib/apikey";
import { AppShell } from "@/components/AppShell";
import { NewProjectButton } from "@/components/NewProjectButton";
import { NewIdeaForm } from "@/components/NewIdeaForm";

const STATUS = { draft: "Nháp", scripting: "Đang lập kịch bản", scripted: "Đang làm cảnh", rendering: "Đang ghép phim", done: "Hoàn thành" } as const;

const REVIEW = {
  pending: { label: "Chờ duyệt", cls: "bg-accent/15 text-accent" },
  approved: { label: "Đã duyệt", cls: "bg-ok/20 text-ok" },
  changes_requested: { label: "Cần sửa", cls: "bg-red-400/15 text-red-300" },
} as const;
type Review = keyof typeof REVIEW;

export default async function ProjectsPage() {
  const user = await requireUser();
  const [projects, keyLast4] = await Promise.all([
    db.project.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      // Latest finished, still-stored video: its sign-off is the project's review state.
      include: { renders: { where: { status: "done", outputKey: { not: null } }, orderBy: { createdAt: "desc" }, take: 1, select: { reviewStatus: true } } },
    }),
    getUserKeyLast4(user.id),
  ]);

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">Dự án video</h1>
        <NewProjectButton />
      </div>
      <NewIdeaForm sceneSeconds={env.SCENE_SECONDS} offline={env.MEDIA_MODE === "offline"} />
      {!keyLast4 && (
        <p className="mb-6 rounded-lg border border-accent/40 bg-accent/10 p-3 text-sm text-accent">
          Bạn chưa nhập API key Google. <Link href="/cai-dat" className="font-medium underline">Vào Cài đặt</Link> để nhập trước khi tạo video.
        </p>
      )}
      {(() => {
        const counts = { pending: 0, changes_requested: 0, approved: 0 } as Record<Review, number>;
        for (const p of projects) if (p.renders[0]) counts[p.renders[0].reviewStatus]++;
        if (!counts.pending && !counts.changes_requested && !counts.approved) return null;
        return (
          <p className="mb-4 flex flex-wrap gap-2 text-sm">
            {(Object.keys(REVIEW) as Review[]).map((k) => (
              <span key={k} className={`rounded-full px-2.5 py-0.5 font-medium ${REVIEW[k].cls}`}>
                {REVIEW[k].label}: {counts[k]}
              </span>
            ))}
          </p>
        );
      })()}
      {projects.length === 0 ? (
        <p className="text-muted">Chưa có dự án nào. Bấm “Tạo video mới” để bắt đầu.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/du-an/${p.id}`} className="block rounded-xl border border-border bg-card p-4 hover:border-accent">
                <p className="flex items-center gap-2 font-medium">
                  <span className="mr-auto">{p.title}</span>
                  {p.renders[0] && (
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${REVIEW[p.renders[0].reviewStatus].cls}`}>
                      {REVIEW[p.renders[0].reviewStatus].label}
                    </span>
                  )}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {STATUS[p.status]} · {p.updatedAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
