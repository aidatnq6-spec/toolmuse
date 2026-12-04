import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { googleClient } from "@/lib/google/client";
import { generateScript } from "@/lib/google/script";
import { getTemplate } from "@/lib/project/options";
import { env } from "@/lib/env";
import { offlineScript } from "@/lib/project/offline";
import { registerHandler, type HandlerCtx } from "@/worker/runner";
import { loadProjectContext } from "@/worker/handlers/context";

export async function handleScript(job: Job, ctx: HandlerCtx): Promise<void> {
  try {
    const { config, refs, product } = await loadProjectContext(job.projectId);
    const template = getTemplate(config.templateId)!;
    const { globalStyle, scenes } =
      env.MEDIA_MODE === "offline"
        ? offlineScript(config, product)
        : await generateScript(googleClient(ctx.apiKey), config, template, [...refs.character, ...refs.product], product);

    await db.$transaction([
      db.scene.deleteMany({ where: { projectId: job.projectId } }),
      db.scene.createMany({ data: scenes.map((s, index) => ({ ...s, index, projectId: job.projectId })) }),
      db.project.update({ where: { id: job.projectId }, data: { status: "scripted", globalStyle } }),
    ]);
  } catch (err) {
    const hasScenes = (await db.scene.count({ where: { projectId: job.projectId } })) > 0;
    await db.project.update({ where: { id: job.projectId }, data: { status: hasScenes ? "scripted" : "draft" } });
    throw err;
  }
}

registerHandler("script", handleScript);
