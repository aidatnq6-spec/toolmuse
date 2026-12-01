import { db } from "@/lib/db";
import { getOwnedScene, jsonError, notFound, withUser, requireApiKey } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";

type Ctx = { params: Promise<{ sceneId: string }> };

/** "Tạo lại" one scene image. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const scene = await getOwnedScene(user.id, (await params).sceneId);
    if (!scene) return notFound();
    const noKey = await requireApiKey(user.id);
    if (noKey) return noKey;
    const claimed = await db.scene.updateMany({
      where: { id: scene.id, imageStatus: { notIn: ["queued", "running"] } },
      data: { imageStatus: "queued", error: null },
    });
    if (claimed.count === 0) return jsonError("Ảnh cảnh này đang được tạo", 409);
    const jobId = await enqueue({ userId: user.id, projectId: scene.projectId, type: "scene_image", sceneId: scene.id });
    return Response.json({ jobId });
  });
