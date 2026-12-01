import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { env } from "@/lib/env";
import { getProjectStatus } from "@/lib/project/status";
import { Studio } from "@/components/studio/Studio";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const status = await getProjectStatus(user.id, (await params).id);
  if (!status) notFound();
  return <Studio initial={status} sceneSeconds={env.SCENE_SECONDS} />;
}
