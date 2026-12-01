import { requireUser } from "@/lib/auth/require-user";
import { getUserKeyLast4 } from "@/lib/apikey";
import { ApiKeyForm } from "@/components/ApiKeyForm";
import { AppShell } from "@/components/AppShell";

export default async function SettingsPage() {
  const user = await requireUser();
  const last4 = await getUserKeyLast4(user.id);
  return (
    <AppShell>
    <div className="mx-auto flex max-w-lg flex-col gap-6">
      <h1 className="text-2xl font-semibold">Cài đặt</h1>
      <section className="flex flex-col gap-3">
        <h2 className="font-medium">API key Google AI Studio</h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Tạo key tại aistudio.google.com (cần bật thanh toán để dùng Veo). Key được mã hóa, Muse không hiển thị lại toàn bộ key.
        </p>
        <ApiKeyForm initialLast4={last4} />
      </section>
    </div>
    </AppShell>
  );
}
