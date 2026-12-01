import { db } from "@/lib/db";
import { getOwnedProject, notFound, withUser } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";

type Ctx = { params: Promise<{ id: string }> };

/** "Tạo ảnh tất cả cảnh": queue every scene whose image is idle or failed. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const scenes = await db.scene.findMany({
      where: { projectId: project.id, imageStatus: { in: ["idle", "failed"] } },
      orderBy: { index: "asc" },
    });
    let queued = 0;
    for (const scene of scenes) {
      const claimed = await db.scene.updateMany({
        where: { id: scene.id, imageStatus: { in: ["idle", "failed"] } },
        data: { imageStatus: "queued", error: null },
      });
      if (claimed.count === 0) continue;
      await enqueue({ userId: user.id, projectId: project.id, type: "scene_image", sceneId: scene.id });
      queued++;
    }
    return Response.json({ queued });
  });
