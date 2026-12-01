import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/require-user";
import { getUserKeyLast4 } from "@/lib/apikey";
import { AppShell } from "@/components/AppShell";
import { NewProjectButton } from "@/components/NewProjectButton";

const STATUS = { draft: "Nháp", scripting: "Đang lập kịch bản", scripted: "Đang làm cảnh", rendering: "Đang ghép phim", done: "Hoàn thành" } as const;

export default async function ProjectsPage() {
  const user = await requireUser();
  const [projects, keyLast4] = await Promise.all([
    db.project.findMany({ where: { userId: user.id }, orderBy: { updatedAt: "desc" } }),
    getUserKeyLast4(user.id),
  ]);

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">Dự án video</h1>
        <NewProjectButton />
      </div>
      {!keyLast4 && (
        <p className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Bạn chưa nhập API key Google. <Link href="/cai-dat" className="font-medium underline">Vào Cài đặt</Link> để nhập trước khi tạo video.
        </p>
      )}
      {projects.length === 0 ? (
        <p className="text-muted">Chưa có dự án nào. Bấm “Tạo video mới” để bắt đầu.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/du-an/${p.id}`} className="block rounded-xl border border-border bg-card p-4 hover:border-accent">
                <p className="font-medium">{p.title}</p>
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
