import { AppShell } from "@/components/AppShell";
import { TemplateLibrary } from "@/components/library/TemplateLibrary";
import { requireAdmin } from "@/lib/admin/access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mẫu dựng — Muse" };

export default async function SharedTemplatesPage() {
  await requireAdmin();
  return (
    <AppShell>
      <div className="flex max-w-3xl flex-col gap-4">
        <div>
          <h1 className="text-[22px] font-bold">Mẫu dựng</h1>
          <p className="text-sm text-muted">Mẫu chung: mọi người dùng được phép đều thấy và dựng trong Claude Code.</p>
        </div>
        <section className="panel p-5">
          <TemplateLibrary scope="shared" />
        </section>
      </div>
    </AppShell>
  );
}
