import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { getImageSet } from "@/lib/images/status";
import { AppShell } from "@/components/AppShell";
import { ImageSetView } from "@/components/images/ImageSetView";

export default async function ImageSetPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const set = await getImageSet(user.id, (await params).id);
  if (!set) notFound();
  return (
    <AppShell>
      <ImageSetView initial={set} />
    </AppShell>
  );
}
