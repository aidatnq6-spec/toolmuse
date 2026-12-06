import { AppShell } from "@/components/AppShell";
import { TemplateLibrary } from "@/components/library/TemplateLibrary";
import { requireAdmin } from "@/lib/admin/access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mẫu chung — Muse" };

export default async function SharedTemplatesPage() {
  await requireAdmin();
  return (
    <AppShell>
      <div className="max-w-6xl">
        <TemplateLibrary
          scope="shared"
          header={
            <>
              <h1 className="text-[22px] font-bold">Mẫu chung</h1>
              <p className="text-sm text-muted">Mẫu chung: mọi người dùng được phép đều thấy và dựng trong Claude Code.</p>
            </>
          }
        />
      </div>
    </AppShell>
  );
}
