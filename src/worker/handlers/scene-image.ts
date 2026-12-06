import { randomUUID } from "node:crypto";
import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { googleClient } from "@/lib/google/client";
import { generateSceneImage } from "@/lib/google/image";
import { env } from "@/lib/env";
import { mockSceneImage } from "@/lib/media/mock";
import { deleteObject, projectKey, putObject } from "@/lib/storage";
import { projectOf, registerHandler, type HandlerCtx } from "@/worker/runner";
import { loadProjectContext } from "@/worker/handlers/context";

const userMessageOf = (err: unknown) => (err as { userMessage?: string })?.userMessage ?? "Lỗi không xác định, vui lòng thử lại";

export async function handleSceneImage(job: Job, ctx: HandlerCtx): Promise<void> {
  const projectId = projectOf(job);
  const scene = await db.scene.findUniqueOrThrow({ where: { id: job.sceneId! } });
  await db.scene.update({ where: { id: scene.id }, data: { imageStatus: "running", error: null } });
  try {
    const { config, refs, project, product } = await loadProjectContext(projectId);
    const photos = { character: refs.character.map((r) => r.data), product: refs.product.map((r) => r.data) };
    const bytes =
      env.MEDIA_MODE !== "google"
        ? await mockSceneImage(scene.hasProduct ? photos : { character: photos.character, product: photos.character.length ? [] : photos.product }, scene.index, config.aspectRatio)
        : await generateSceneImage(googleClient(ctx.apiKey), photos, scene, config, project.globalStyle, product);
    const key = projectKey(job.userId, projectId, `scenes/${scene.index}/image-${randomUUID()}.png`);
    await putObject(key, bytes, "image/png");
    if (scene.imageKey) await deleteObject(scene.imageKey).catch(() => {});
    // A new image invalidates the scene's video.
    await db.scene.update({
      where: { id: scene.id },
      data: { imageStatus: "done", imageKey: key, videoStatus: "idle", error: null },
    });
  } catch (err) {
    await db.scene.update({ where: { id: scene.id }, data: { imageStatus: "failed", error: userMessageOf(err) } });
    throw err;
  }
}

registerHandler("scene_image", handleSceneImage);
