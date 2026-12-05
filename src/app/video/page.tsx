import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/require-user";
import { signedUrl, videoFileName } from "@/lib/storage";
import { daysLeftLabel } from "@/worker/handlers/cleanup";
import { AppShell } from "@/components/AppShell";
import { CopyButton } from "@/components/CopyButton";
import { AI_LABEL_NOTICE, Notice } from "@/components/ui";

export default async function MyVideosPage() {
  const user = await requireUser();
  const renders = await db.render.findMany({
    where: { status: "done", outputKey: { not: null }, project: { userId: user.id } },
    include: { project: { select: { id: true, title: true, updatedAt: true } } },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  const now = new Date();
  const items = await Promise.all(
    renders.map(async (r) => ({
      ...r,
      videoUrl: await signedUrl(r.outputKey!),
      downloadUrl: await signedUrl(r.outputKey!, 3600, videoFileName(r.project.title)),
      captionText: [r.caption, r.hashtags.join(" ")].filter(Boolean).join("\n\n"),
    })),
  );

  return (
    <AppShell>
      <h1 className="text-[22px] font-bold">Video của tôi</h1>
      <p className="text-sm text-muted">Video và ảnh được lưu 30 ngày kể từ lần chỉnh sửa cuối, sau đó tự xóa. Hãy tải về để giữ lâu dài.</p>
      <Notice className="mb-6 mt-1">{AI_LABEL_NOTICE}</Notice>
      {items.length === 0 ? (
        <p className="text-muted">Chưa có video nào ghép xong.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {items.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 panel p-3">
              <video src={r.videoUrl} preload="metadata" controls playsInline className="aspect-[9/16] w-full rounded-lg bg-black object-contain" />
              <div className="text-sm">
                <Link href={`/du-an/${r.project.id}`} className="font-medium hover:underline">{r.project.title}</Link>
                <p className="text-muted">
                  {r.createdAt.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · {daysLeftLabel(r.project.updatedAt, now)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={r.downloadUrl} className="inline-flex min-h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">Tải video</a>
                {r.captionText && <CopyButton text={r.captionText} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
