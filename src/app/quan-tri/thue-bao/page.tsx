import { AppShell } from "@/components/AppShell";
import { BillingAdmin } from "@/components/billing/BillingAdmin";
import { requireAdmin } from "@/lib/admin/access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Thuê bao — Muse" };

export default async function BillingAdminPage() {
  await requireAdmin();
  return (
    <AppShell>
      <div className="flex max-w-4xl flex-col gap-4">
        <div>
          <h1 className="text-[22px] font-bold">Thuê bao</h1>
          <p className="text-sm text-muted">Giá gói, giao dịch cần xem tay, tặng ngày và đơn gần đây.</p>
        </div>
        <BillingAdmin />
      </div>
    </AppShell>
  );
}
