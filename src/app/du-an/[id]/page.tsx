import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { getBuildView } from "@/lib/build/status";
import { getProjectStatus } from "@/lib/project/status";
import { AppShell } from "@/components/AppShell";
import { BuildView } from "@/components/build/BuildView";
import { Studio } from "@/components/studio/Studio";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const project = await db.project.findFirst({ where: { id, userId: user.id }, select: { buildTemplateId: true } });
  if (!project) notFound();
  if (project.buildTemplateId) {
    // A template build: the build machine made the video, there is no Studio.
    const view = await getBuildView(user.id, id);
    if (!view) notFound();
    return (
      <AppShell>
        <BuildView initial={view} />
      </AppShell>
    );
  }
  const status = await getProjectStatus(user.id, id);
  if (!status) notFound();
  return (
    <AppShell>
      <Studio initial={status} sceneSeconds={env.SCENE_SECONDS} />
    </AppShell>
  );
}
