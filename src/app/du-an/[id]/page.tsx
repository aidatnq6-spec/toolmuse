import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { getProjectStatus } from "@/lib/project/status";
import { AppShell } from "@/components/AppShell";
import { Wizard } from "@/components/wizard/Wizard";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const status = await getProjectStatus(user.id, (await params).id);
  if (!status) notFound();
  return (
    <AppShell>
      <Wizard initial={status} />
    </AppShell>
  );
}
