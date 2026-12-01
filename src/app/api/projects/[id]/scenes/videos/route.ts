import { db } from "@/lib/db";
import { getOwnedProject, notFound, withUser, requireApiKey, requireVideoKey } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";

type Ctx = { params: Promise<{ id: string }> };

/** "Tạo video tất cả cảnh": queue every scene with an approved image whose video is idle or failed. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const noKey = (await requireVideoKey(user.id, project.config)) ?? (await requireApiKey(user.id));
    if (noKey) return noKey;
    const scenes = await db.scene.findMany({
      where: { projectId: project.id, videoStatus: { in: ["idle", "failed"] } },
      orderBy: { index: "asc" },
    });
    let queued = 0;
    let skipped = 0;
    for (const scene of scenes) {
      if (scene.imageStatus !== "done" || !scene.imageKey) {
        skipped++;
        continue;
      }
      const claimed = await db.scene.updateMany({
        where: { id: scene.id, videoStatus: { in: ["idle", "failed"] } },
        data: { videoStatus: "queued", error: null },
      });
      if (claimed.count === 0) continue;
      await enqueue({ userId: user.id, projectId: project.id, type: "scene_video", sceneId: scene.id });
      queued++;
    }
    return Response.json({ queued, skipped });
  });
