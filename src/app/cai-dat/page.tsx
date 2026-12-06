import Link from "next/link";
import { requireUser } from "@/lib/auth/require-user";
import { getUserKeyLast4 } from "@/lib/apikey";
import { ApiKeyForm } from "@/components/ApiKeyForm";
import { AppShell } from "@/components/AppShell";
import { BrandSettings } from "@/components/brand/BrandSettings";
import { RunnerSettings } from "@/components/build/RunnerSettings";
import { Subscription } from "@/components/billing/Subscription";
import { SubscribeCard } from "@/components/billing/SubscribeCard";
import { McpConnect } from "@/components/library/McpConnect";
import { PublishSettings } from "@/components/publish/PublishSettings";
import { TemplateLibrary } from "@/components/library/TemplateLibrary";
import { SettingsCard, type CardStatus } from "@/components/settings/SettingsCard";
import { SettingsHash } from "@/components/settings/SettingsHash";
import { libraryAccess } from "@/lib/billing/entitlements";
import { DEFAULT_PLANS } from "@/lib/billing/plans";
import { runnerOnline } from "@/lib/build/status";
import { db } from "@/lib/db";
import { publishSettingsView } from "@/lib/publish/settings";
import { SETTINGS_TAB_LABEL, settingsTab, tabHref, type SettingsTab } from "@/lib/settings-tabs";

export const metadata = { title: "Cài đặt — Muse" };

const keyStatus = (last4: string | null): CardStatus => (last4 ? { on: true, label: "Đã có key" } : { on: false, label: "Chưa có key" });

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ muc?: string | string[] }> }) {
  const user = await requireUser();
  const tab = settingsTab((await searchParams).muc);
  const [googleLast4, openrouterLast4, access, monthly, publish, mcpKey, runner] = await Promise.all([
    getUserKeyLast4(user.id),
    getUserKeyLast4(user.id, "openrouter"),
    libraryAccess(user),
    db.plan.findUnique({ where: { code: "1m" }, select: { priceVnd: true } }),
    publishSettingsView(user.id),
    db.mcpKey.findUnique({ where: { userId: user.id }, select: { id: true } }),
    db.runner.findUnique({ where: { userId: user.id }, select: { lastSeenAt: true } }),
  ]);
  const priceVnd = monthly?.priceVnd ?? DEFAULT_PLANS[0].priceVnd;
  const publishStatus: CardStatus = publish.last4 && publish.profile ? { on: true, label: "Đã cài" } : { on: false, label: "Chưa cài" };
  const claudeStatus: CardStatus = mcpKey ? { on: true, label: "Đã tạo mã" } : { on: false, label: "Chưa nối" };
  const runnerStatus: CardStatus = runnerOnline(runner?.lastSeenAt ?? null)
    ? { on: true, label: "Đang chạy" }
    : { on: false, label: runner ? "Ngoại tuyến" : "Chưa kết nối" };

  return (
    <AppShell>
      <SettingsHash current={tab} />
      <div className="max-w-6xl">
        <h1 className="text-[22px] font-bold">Cài đặt</h1>
        <nav aria-label="Mục cài đặt" className="my-4 flex gap-1 overflow-x-auto border-b border-border">
          {(Object.keys(SETTINGS_TAB_LABEL) as SettingsTab[]).map((t) => (
            <Link
              key={t}
              href={tabHref(t)}
              aria-current={t === tab ? "page" : undefined}
              className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold ${
                t === tab ? "border-accent text-accent" : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {SETTINGS_TAB_LABEL[t]}
            </Link>
          ))}
        </nav>

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {tab === "tai-khoan" && (
            <SettingsCard id="thue-bao" title="Thuê bao" wide>
              <Subscription />
            </SettingsCard>
          )}

          {tab === "khoa-api" && (
            <>
              <SettingsCard
                id="khoa-google"
                title="Google AI Studio"
                status={keyStatus(googleLast4)}
                desc="Dùng cho kịch bản, ảnh, ảnh cảnh và video Gemini Omni. Tạo key tại aistudio.google.com (cần có số dư trả trước). Key được mã hóa, Muse không hiển thị lại toàn bộ key."
              >
                <ApiKeyForm initialLast4={googleLast4} />
              </SettingsCard>
              <SettingsCard
                id="khoa-openrouter"
                title="OpenRouter"
                status={keyStatus(openrouterLast4)}
                desc="Dùng khi dự án chọn “Nguồn tạo video: OpenRouter · Veo 3.1 Lite”. Tạo key tại openrouter.ai → Keys, nạp tiền tại openrouter.ai → Credits. Key được mã hóa."
              >
                <ApiKeyForm initialLast4={openrouterLast4} provider="openrouter" />
              </SettingsCard>
            </>
          )}

          {tab === "dang-tu-dong" && (
            <SettingsCard
              id="dang-tu-dong"
              title="Đăng tự động qua Upload-Post"
              status={publishStatus}
              wide
              desc="Duyệt video xong, Muse tự đăng lên TikTok, Fanpage và YouTube. Tạo hồ sơ và nối ba kênh tại app.upload-post.com, rồi nhập khóa API và tên hồ sơ. TikTok cần gói trả phí."
            >
              <div className="max-w-xl">
                <PublishSettings />
              </div>
            </SettingsCard>
          )}

          {tab === "thuong-hieu" && (
            <SettingsCard
              id="thuong-hieu"
              title="Thương hiệu"
              wide
              desc="Màu, font và logo dùng cho phụ đề, video ghép, ảnh Tạo Ảnh và video dựng theo mẫu. Thương hiệu mặc định được gắn cho dự án mới."
            >
              <BrandSettings />
            </SettingsCard>
          )}

          {tab === "dung-theo-mau" && (
            <>
              <SettingsCard
                id="ket-noi-claude"
                title="Kết nối Claude"
                status={claudeStatus}
                desc="Nối Claude Code trên máy bạn với Muse để dựng video theo các mẫu trên Muse ngay trong lúc trò chuyện."
              >
                <McpConnect priceVnd={priceVnd} />
              </SettingsCard>
              <SettingsCard
                id="may-dung"
                title="Máy dựng"
                status={runnerStatus}
                desc="Máy có Claude Code và các skill dựng video. Muse gửi việc dựng theo mẫu sang máy này và nhận video về để duyệt."
              >
                <RunnerSettings />
              </SettingsCard>
              <section id="mau-cua-toi" className="panel scroll-mt-20 p-5 lg:col-span-2">
                {access.allowed || access.kind === "expired" ? (
                  <TemplateLibrary
                    scope="mine"
                    canUpload={access.canUploadPrivate}
                    expired={access.kind === "expired"}
                    header={
                      <>
                        <h2 className="font-bold">Mẫu của tôi</h2>
                        <p className="text-sm text-muted">Skill dựng video của riêng bạn. Chỉ bạn thấy và dùng được.</p>
                      </>
                    }
                  />
                ) : (
                  <div className="flex flex-col gap-3">
                    <h2 className="font-bold">Mẫu của tôi</h2>
                    <p className="text-sm text-muted">Skill dựng video của riêng bạn. Chỉ bạn thấy và dùng được.</p>
                    <SubscribeCard priceVnd={priceVnd} />
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
