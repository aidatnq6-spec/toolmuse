import { db } from "@/lib/db";
import { getOwnedScene, jsonError, notFound, withUser, requireApiKey, requireVideoKey } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";

type Ctx = { params: Promise<{ sceneId: string }> };

/** "Tạo lại" one scene video. Requires an approved image. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const scene = await getOwnedScene(user.id, (await params).sceneId);
    if (!scene) return notFound();
    const project = await db.project.findUniqueOrThrow({ where: { id: scene.projectId }, select: { config: true } });
    const noKey = (await requireVideoKey(user.id, project.config)) ?? (await requireApiKey(user.id));
    if (noKey) return noKey;
    if (scene.imageStatus !== "done" || !scene.imageKey) return jsonError("Cần tạo ảnh cảnh này trước", 409);
    const claimed = await db.scene.updateMany({
      where: { id: scene.id, videoStatus: { notIn: ["queued", "running"] } },
      data: { videoStatus: "queued", error: null },
    });
    if (claimed.count === 0) return jsonError("Video cảnh này đang được tạo", 409);
    const jobId = await enqueue({ userId: user.id, projectId: scene.projectId, type: "scene_video", sceneId: scene.id });
    return Response.json({ jobId });
  });
