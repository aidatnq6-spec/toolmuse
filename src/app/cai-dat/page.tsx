import { requireUser } from "@/lib/auth/require-user";
import { getUserKeyLast4 } from "@/lib/apikey";
import { ApiKeyForm } from "@/components/ApiKeyForm";
import { AppShell } from "@/components/AppShell";
import { RunnerSettings } from "@/components/build/RunnerSettings";
import { Subscription } from "@/components/billing/Subscription";
import { SubscribeCard } from "@/components/billing/SubscribeCard";
import { McpConnect } from "@/components/library/McpConnect";
import { PublishSettings } from "@/components/publish/PublishSettings";
import { TemplateLibrary } from "@/components/library/TemplateLibrary";
import { libraryAccess } from "@/lib/billing/entitlements";
import { DEFAULT_PLANS } from "@/lib/billing/plans";
import { db } from "@/lib/db";

export default async function SettingsPage() {
  const user = await requireUser();
  const [googleLast4, openrouterLast4, access, monthly] = await Promise.all([
    getUserKeyLast4(user.id),
    getUserKeyLast4(user.id, "openrouter"),
    libraryAccess(user),
    db.plan.findUnique({ where: { code: "1m" }, select: { priceVnd: true } }),
  ]);
  const priceVnd = monthly?.priceVnd ?? DEFAULT_PLANS[0].priceVnd;
  return (
    <AppShell>
      <div className="flex max-w-xl flex-col gap-4">
        <h1 className="text-[22px] font-bold">Cài đặt</h1>
        <section id="thue-bao" className="panel flex scroll-mt-20 flex-col gap-3 p-5">
          <h2 className="font-bold">Thuê bao</h2>
          <Subscription />
        </section>
        <section className="panel flex flex-col gap-3 p-5">
          <h2 className="font-bold">API key Google AI Studio</h2>
          <p className="text-sm text-muted">
            Dùng cho kịch bản, ảnh cảnh và video Gemini Omni. Tạo key tại aistudio.google.com (cần có số dư trả trước). Key được mã hóa, Muse không hiển thị lại toàn bộ key.
          </p>
          <ApiKeyForm initialLast4={googleLast4} />
        </section>
        <section className="panel flex flex-col gap-3 p-5">
          <h2 className="font-bold">API key OpenRouter</h2>
          <p className="text-sm text-muted">
            Dùng khi dự án chọn “Nguồn tạo video: OpenRouter · Veo 3.1 Lite”. Tạo key tại openrouter.ai → Keys, nạp tiền tại openrouter.ai → Credits. Key được mã hóa.
          </p>
          <ApiKeyForm initialLast4={openrouterLast4} provider="openrouter" />
        </section>
        <section id="dang-tu-dong" className="panel flex scroll-mt-20 flex-col gap-3 p-5">
          <h2 className="font-bold">Đăng tự động</h2>
          <p className="text-sm text-muted">
            Duyệt video xong, Muse tự đăng lên TikTok, Fanpage và YouTube qua Upload-Post. Tạo hồ sơ và nối ba kênh tại app.upload-post.com, rồi nhập khóa API và tên hồ sơ. TikTok cần gói trả phí.
          </p>
          <PublishSettings />
        </section>
        <section id="ket-noi-claude" className="panel flex scroll-mt-20 flex-col gap-3 p-5">
          <h2 className="font-bold">Kết nối Claude</h2>
          <p className="text-sm text-muted">Nối Claude Code trên máy bạn với Muse để dựng video theo các mẫu trên Muse ngay trong lúc trò chuyện.</p>
          <McpConnect priceVnd={priceVnd} />
        </section>
        <section id="mau-cua-toi" className="panel flex scroll-mt-20 flex-col gap-3 p-5">
          <h2 className="font-bold">Mẫu của tôi</h2>
          <p className="text-sm text-muted">Skill dựng video của riêng bạn. Chỉ bạn thấy và dùng được.</p>
          {access.allowed || access.kind === "expired" ? (
            <TemplateLibrary scope="mine" canUpload={access.canUploadPrivate} expired={access.kind === "expired"} />
          ) : (
            <SubscribeCard priceVnd={priceVnd} />
          )}
        </section>
        <section id="may-dung" className="panel flex scroll-mt-20 flex-col gap-3 p-5">
          <h2 className="font-bold">Máy dựng</h2>
          <p className="text-sm text-muted">
            Máy có Claude Code và các skill dựng video. Muse gửi việc dựng theo mẫu sang máy này và nhận video về để duyệt.
          </p>
          <RunnerSettings />
        </section>
      </div>
    </AppShell>
  );
}
