import { AppShell } from "@/components/AppShell";
import { OfficeLoader } from "@/components/office/OfficeLoader";
import { requireAdmin } from "@/lib/admin/access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Văn phòng 3D — Muse" };

export default async function OfficePage() {
  await requireAdmin();
  return (
    <AppShell>
      <div className="mb-4">
        <h1 className="text-[22px] font-bold">Văn phòng 3D</h1>
        <p className="text-sm text-muted">Theo dõi mọi job trên hệ thống — làm mới 3 giây/lần. Kéo để xoay, cuộn để phóng to, bấm vào phòng để xem chi tiết.</p>
      </div>
      <OfficeLoader />
    </AppShell>
  );
}
