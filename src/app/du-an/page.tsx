import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/require-user";
import { userAttention } from "@/lib/admin/office";
import { BUILD_STATUS } from "@/lib/build/labels";
import { projectSource, sourceLabel } from "@/lib/project/sources";
import { signedUrl } from "@/lib/storage";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/icons";
import { ProjectActions } from "@/components/ProjectActions";
import { AttentionCard } from "@/components/office/AttentionLists";

const STATUS = { draft: "Nháp", scripting: "Đang lập kịch bản", scripted: "Đang làm cảnh", rendering: "Đang ghép phim", done: "Hoàn thành" } as const;

const REVIEW = {
  pending: { label: "Chờ duyệt", cls: "bg-warn-soft text-warn" },
  approved: { label: "Đã duyệt", cls: "bg-ok-soft text-ok" },
  changes_requested: { label: "Cần sửa", cls: "bg-danger-soft text-danger" },
} as const;
const FAILED = { label: "Lỗi", cls: "bg-danger-soft text-danger" };

/** List filter in the URL (?loc=...). */
const FILTERS = [
  { id: undefined, label: "Tất cả" },
  { id: "dang-lam", label: "Đang làm" },
  { id: "hoan-thanh", label: "Hoàn thành" },
] as const;

type Props = { searchParams: Promise<{ loc?: string }> };

/** Every project: what needs the user first, then the list. New videos start on /tao-video. */
export default async function ProjectsPage({ searchParams }: Props) {
  const user = await requireUser();
  const { loc } = await searchParams;
  const [all, attention] = await Promise.all([
    db.project.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        // Latest finished, still-stored video: its sign-off is the project's review state.
        renders: { where: { status: "done", outputKey: { not: null } }, orderBy: { createdAt: "desc" }, take: 1, select: { reviewStatus: true, outputKey: true, createdAt: true } },
        scenes: { select: { videoStatus: true } },
        assets: { where: { kind: "reference" }, select: { id: true }, take: 1 },
        builds: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } },
      },
    }),
    userAttention(user.id),
  ]);
  const filter = FILTERS.find((f) => f.id === loc)?.id;
  const projects = all.filter((p) => (filter === "hoan-thanh" ? p.status === "done" : filter === "dang-lam" ? p.status !== "done" : true));

  const videoUrls = new Map(await Promise.all(projects.map(async (p) => [p.id, p.renders[0]?.outputKey ? await signedUrl(p.renders[0].outputKey) : undefined] as const)));
  const failed = new Set(attention.filter((i) => i.kind === "error").map((i) => i.projectId));

  return (
    <AppShell>
      <div className="mx-auto flex max-w-[920px] flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="text-[22px] font-bold">Dự án</h1>
            <p className="text-sm text-muted">Theo dõi các video đang làm và việc cần bạn xử lý</p>
          </div>
          <Link href="/tao-video" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">
            <Icon name="plus" />
            Tạo video mới
          </Link>
        </div>
        {attention.length > 0 && <AttentionCard items={attention} />}
        <section className="panel p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-base font-bold">Tất cả dự án · {all.length}</h2>
            {FILTERS.map((f) => {
              const on = f.id === filter;
              return (
                <Link
                  key={f.label}
                  href={f.id ? `/du-an?loc=${f.id}` : "/du-an"}
                  aria-current={on ? "page" : undefined}
                  className={`inline-flex min-h-9 items-center rounded-full px-3 text-[13px] font-semibold ${on ? "bg-accent text-accent-fg" : "bg-card-2 hover:text-accent"}`}
                >
                  {f.label}
                </Link>
              );
            })}
          </div>
          {projects.length === 0 ? (
            <p className="text-sm text-muted">
              {all.length === 0 ? (
                <>
                  Chưa có dự án nào. <Link href="/tao-video" className="font-medium text-accent underline">Tạo video đầu tiên</Link>.
                </>
              ) : (
                "Không có dự án nào ở mục này."
              )}
            </p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
                {projects.map((p) => {
                  const build = p.builds[0];
                  // A template build reads by its build until the video is in; then by review, like any project.
                  const badge =
                    build && build.status !== "done" ? BUILD_STATUS[build.status] : failed.has(p.id) ? FAILED : p.renders[0] && REVIEW[p.renders[0].reviewStatus];
                  const clips = p.scenes.filter((s) => s.videoStatus === "done").length;
                  return (
                    <li key={p.id} className="flex flex-wrap items-center gap-2.5 py-3">
                      <div className="min-w-0 flex-[1_1_200px]">
                        <Link href={`/du-an/${p.id}`} className="font-bold [overflow-wrap:anywhere] hover:underline">
                          {p.title}
                        </Link>
                        <p className="text-[13px] text-muted">
                          {!build && `${STATUS[p.status]} · `}{sourceLabel(projectSource(p.config, p.assets.length > 0, !!p.buildTemplateId))}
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
    </AppShell>
  );
}
