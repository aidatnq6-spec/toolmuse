import { randomUUID } from "node:crypto";
import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { googleClient } from "@/lib/google/client";
import { UserError } from "@/lib/google/errors";
import { generateSceneVideo } from "@/lib/google/video";
import { env } from "@/lib/env";
import { mockSceneVideo } from "@/lib/media/mock";
import { getUserKey } from "@/lib/apikey";
import { OR_MSG, generateSceneVideoOpenRouter } from "@/lib/openrouter/video";
import { withOpenRouterFallback } from "@/lib/openrouter/fallback";
import { deleteObject, getObject, projectKey, putObject } from "@/lib/storage";
import { projectOf, registerHandler, type HandlerCtx } from "@/worker/runner";
import { loadProjectContext } from "@/worker/handlers/context";

const userMessageOf = (err: unknown) => (err as { userMessage?: string })?.userMessage ?? "Lỗi không xác định, vui lòng thử lại";

export async function handleSceneVideo(job: Job, ctx: HandlerCtx): Promise<void> {
  const projectId = projectOf(job);
  const scene = await db.scene.findUniqueOrThrow({ where: { id: job.sceneId! } });
  await db.scene.update({ where: { id: scene.id }, data: { videoStatus: "running", error: null } });
  try {
    if (scene.imageStatus !== "done" || !scene.imageKey) throw new UserError("Cần tạo ảnh cảnh này trước");
    const { config, project, product } = await loadProjectContext(projectId);
    const image = await getObject(scene.imageKey);
    // OpenRouter is always a real call (it is chosen per project); Google follows MEDIA_MODE.
    // A Google project falls back to OpenRouter when Google refuses (quota, key, credit) and an OpenRouter key is saved.
    let bytes: Buffer;
    let videoVia: string | null = null;
    const orOpts = { globalStyle: project.globalStyle, product };
    if (config.videoProvider === "openrouter") {
      const orKey = await getUserKey(job.userId, "openrouter");
      if (!orKey) throw new UserError(OR_MSG.noKey);
      bytes = await generateSceneVideoOpenRouter(orKey, image, scene, config, orOpts);
    } else if (env.MEDIA_MODE !== "google") {
      bytes = await mockSceneVideo(image, env.SCENE_SECONDS, config.aspectRatio);
    } else {
      const made = await withOpenRouterFallback(
        job.userId,
        () => generateSceneVideo(googleClient(ctx.apiKey), ctx.apiKey, image, scene, config, orOpts),
        (orKey) => generateSceneVideoOpenRouter(orKey, image, scene, config, orOpts),
      );
      bytes = made.value;
      if (made.via === "openrouter") videoVia = "openrouter";
    }
    const key = projectKey(job.userId, projectId, `scenes/${scene.index}/video-${randomUUID()}.mp4`);
    await putObject(key, bytes, "video/mp4");
    if (scene.videoKey) await deleteObject(scene.videoKey).catch(() => {});
    await db.scene.update({ where: { id: scene.id }, data: { videoStatus: "done", videoKey: key, videoVia, error: null } });
  } catch (err) {
    await db.scene.update({ where: { id: scene.id }, data: { videoStatus: "failed", error: userMessageOf(err) } });
    throw err;
  }
}

registerHandler("scene_video", handleSceneVideo);
