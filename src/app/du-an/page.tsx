import Link from "next/link";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/auth/require-user";
import { userAttention } from "@/lib/admin/office";
import { getUserKeyLast4 } from "@/lib/apikey";
import { signedUrl, videoFileName } from "@/lib/storage";
import { AppShell } from "@/components/AppShell";
import { LatestVideo } from "@/components/LatestVideo";
import { NewProjectButton } from "@/components/NewProjectButton";
import { ProjectActions } from "@/components/ProjectActions";
import { NewIdeaForm } from "@/components/NewIdeaForm";
import { AttentionCard } from "@/components/office/AttentionLists";

const STATUS = { draft: "Nháp", scripting: "Đang lập kịch bản", scripted: "Đang làm cảnh", rendering: "Đang ghép phim", done: "Hoàn thành" } as const;

const REVIEW = {
  pending: { label: "Chờ duyệt", cls: "bg-warn-soft text-warn" },
  approved: { label: "Đã duyệt", cls: "bg-ok-soft text-ok" },
  changes_requested: { label: "Cần sửa", cls: "bg-danger-soft text-danger" },
} as const;
const FAILED = { label: "Lỗi", cls: "bg-danger-soft text-danger" };

export default async function ProjectsPage() {
  const user = await requireUser();
  const [projects, keyLast4, attention] = await Promise.all([
    db.project.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        // Latest finished, still-stored video: its sign-off is the project's review state.
        renders: { where: { status: "done", outputKey: { not: null } }, orderBy: { createdAt: "desc" }, take: 1, select: { reviewStatus: true, outputKey: true, createdAt: true } },
        scenes: { select: { videoStatus: true } },
      },
    }),
    getUserKeyLast4(user.id),
    userAttention(user.id),
  ]);

  const videoUrls = new Map(await Promise.all(projects.map(async (p) => [p.id, p.renders[0]?.outputKey ? await signedUrl(p.renders[0].outputKey) : undefined] as const)));
  const failed = new Set(attention.filter((i) => i.kind === "error").map((i) => i.projectId));
  const latest = projects.filter((p) => p.renders[0]).sort((a, b) => b.renders[0].createdAt.getTime() - a.renders[0].createdAt.getTime())[0];

  return (
    <AppShell>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-[22px] font-bold">Dự án</h1>
          <p className="text-sm text-muted">Tạo video mới và theo dõi các video đang làm</p>
        </div>
        <NewProjectButton />
      </div>
      {!keyLast4 && (
        <p className="mb-4 rounded-xl bg-warn-soft p-3 text-sm text-warn">
          Bạn chưa nhập API key Google. <Link href="/cai-dat" className="font-medium underline">Vào Cài đặt</Link> để nhập trước khi tạo video.
        </p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <NewIdeaForm sceneSeconds={env.SCENE_SECONDS} offline={env.MEDIA_MODE === "offline"} />
          <section className="panel p-5">
            <h2 className="mb-3 text-base font-bold">Dự án video · {projects.length}</h2>
            {projects.length === 0 ? (
              <p className="text-sm text-muted">Chưa có dự án nào. Nhập ý tưởng ở trên rồi bấm “Tạo video” để bắt đầu.</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {projects.map((p) => {
                  const badge = failed.has(p.id) ? FAILED : p.renders[0] && REVIEW[p.renders[0].reviewStatus];
                  const clips = p.scenes.filter((s) => s.videoStatus === "done").length;
                  return (
                    <li key={p.id} className="flex flex-wrap items-center gap-2.5 py-3">
                      <div className="min-w-0 flex-[1_1_200px]">
                        <Link href={`/du-an/${p.id}`} className="font-bold [overflow-wrap:anywhere] hover:underline">
                          {p.title}
                        </Link>
                        <p className="text-[13px] text-muted">
                          {STATUS[p.status]}
                          {p.scenes.length > 0 && ` · ${clips}/${p.scenes.length} clip`} · {p.updatedAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" })}
                        </p>
                      </div>
                      {badge && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${badge.cls}`}>{badge.label}</span>}
                      <ProjectActions id={p.id} title={p.title} videoUrl={videoUrls.get(p.id)} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <AttentionCard items={attention} />
          {latest && (
            <LatestVideo title={latest.title} src={videoUrls.get(latest.id)!} downloadUrl={await signedUrl(latest.renders[0].outputKey!, 3600, videoFileName(latest.title))} />
          )}
        </div>
      </div>
    </AppShell>
  );
}
