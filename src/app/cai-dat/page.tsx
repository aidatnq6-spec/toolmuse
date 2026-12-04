import { requireUser } from "@/lib/auth/require-user";
import { getUserKeyLast4 } from "@/lib/apikey";
import { ApiKeyForm } from "@/components/ApiKeyForm";
import { AppShell } from "@/components/AppShell";

export default async function SettingsPage() {
  const user = await requireUser();
  const [googleLast4, openrouterLast4] = await Promise.all([getUserKeyLast4(user.id), getUserKeyLast4(user.id, "openrouter")]);
  return (
    <AppShell>
      <div className="mx-auto flex max-w-lg flex-col gap-8">
        <h1 className="text-2xl font-semibold">Cài đặt</h1>
        <section className="flex flex-col gap-3">
          <h2 className="font-medium">API key Google AI Studio</h2>
          <p className="text-sm text-muted">
            Dùng cho kịch bản, ảnh cảnh và video Gemini Omni. Tạo key tại aistudio.google.com (cần có số dư trả trước). Key được mã hóa, Muse không hiển thị lại toàn bộ key.
          </p>
          <ApiKeyForm initialLast4={googleLast4} />
        </section>
        <section className="flex flex-col gap-3">
          <h2 className="font-medium">API key OpenRouter</h2>
          <p className="text-sm text-muted">
            Dùng khi dự án chọn “Nguồn tạo video: OpenRouter · Veo 3.1 Lite”. Tạo key tại openrouter.ai → Keys, nạp tiền tại openrouter.ai → Credits. Key được mã hóa.
          </p>
          <ApiKeyForm initialLast4={openrouterLast4} provider="openrouter" />
        </section>
      </div>
    </AppShell>
  );
}
