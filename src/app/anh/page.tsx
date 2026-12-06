import Link from "next/link";
import { requireUser } from "@/lib/auth/require-user";
import { PURPOSES } from "@/lib/images/purposes";
import { listImageSets } from "@/lib/images/status";
import { daysLeftLabel } from "@/worker/handlers/cleanup";
import { AppShell } from "@/components/AppShell";
import { DeleteSetButton } from "@/components/images/DeleteSetButton";

export default async function MyImagesPage() {
  const user = await requireUser();
  const sets = await listImageSets(user.id);
  const now = new Date();
  return (
    <AppShell>
      <h1 className="text-[22px] font-bold">Ảnh của tôi</h1>
      <p className="mb-6 text-sm text-muted">Ảnh được lưu 30 ngày kể từ lần chỉnh sửa cuối, sau đó tự xóa. Hãy tải về để giữ lâu dài.</p>
      {sets.length === 0 ? (
        <p className="text-muted">
          Chưa có ảnh nào. Bấm <Link href="/tao-anh" className="font-medium underline">Tạo Ảnh</Link> để bắt đầu.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {sets.map((s) => (
            <li key={s.id} className="panel flex flex-col gap-3 p-3">
              <Link href={`/anh/${s.id}`} className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-card-2">
                {s.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.coverUrl} alt="" className="size-full object-contain" />
                ) : s.state === "failed" ? (
                  <span className="text-sm text-danger">Lỗi, mở để thử lại</span>
                ) : s.state === "working" ? (
                  <span className="text-sm text-muted">Đang tạo…</span>
                ) : (
                  <span className="text-sm text-muted">Chưa có ảnh</span>
                )}
              </Link>
              <div className="text-sm">
                <Link href={`/anh/${s.id}`} className="font-medium hover:underline">
                  {PURPOSES[s.purpose].label} · {s.count} ảnh
                </Link>
                <p className="text-muted">{s.prompt.length > 80 ? `${s.prompt.slice(0, 80)}…` : s.prompt}</p>
                <p className="text-muted">
                  {new Date(s.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · {daysLeftLabel(new Date(s.updatedAt), now)}
                </p>
              </div>
              <DeleteSetButton id={s.id} />
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
