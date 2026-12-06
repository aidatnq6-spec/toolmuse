import type { Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { googleClient } from "@/lib/google/client";
import { analyzeReference } from "@/lib/google/reference";
import { generateScript } from "@/lib/google/script";
import { shrinkForAnalysis } from "@/lib/media/shrink";
import { fetchArticle } from "@/lib/project/article";
import { articleLinkTitle } from "@/lib/project/idea";
import { getTemplate } from "@/lib/project/options";
import { getObject } from "@/lib/storage";
import { env } from "@/lib/env";
import { offlineScript } from "@/lib/project/offline";
import { projectOf, registerHandler, type HandlerCtx } from "@/worker/runner";
import { loadProjectContext, type ProjectContext } from "@/worker/handlers/context";

/** The article's text: pasted, or downloaded from its link (which also gives the project its real title). */
async function readArticle({ project, config }: ProjectContext): Promise<{ title?: string; text?: string }> {
  if (config.article) return { text: config.article };
  if (!config.articleUrl) return {};
  const { title, text } = await fetchArticle(config.articleUrl);
  if (title) await db.project.updateMany({ where: { id: project.id, title: articleLinkTitle(config.articleUrl) }, data: { title: title.slice(0, 120) } });
  return { title, text };
}

/** Notes on how the user's sample video is built, if they gave one. */
async function studyReference({ config, referenceKey }: ProjectContext, apiKey: string): Promise<string | undefined> {
  if (referenceKey) return analyzeReference(googleClient(apiKey), { video: await shrinkForAnalysis(await getObject(referenceKey)) });
  if (config.referenceUrl) return analyzeReference(googleClient(apiKey), { youtube: config.referenceUrl });
}

export async function handleScript(job: Job, ctx: HandlerCtx): Promise<void> {
  const projectId = projectOf(job);
  try {
    const context = await loadProjectContext(projectId);
    const { config, refs, product } = context;
    const article = await readArticle(context);
    const template = getTemplate(config.templateId)!;
    const { globalStyle, scenes } =
      env.MEDIA_MODE === "offline"
        ? offlineScript(article.title ? { ...config, idea: article.title } : config, product)
        : await generateScript(googleClient(ctx.apiKey), config, template, [...refs.character, ...refs.product], product, {
            article: article.text,
            reference: await studyReference(context, ctx.apiKey),
          });

    await db.$transaction([
      db.scene.deleteMany({ where: { projectId: projectId } }),
      db.scene.createMany({ data: scenes.map((s, index) => ({ ...s, index, projectId: projectId })) }),
      db.project.update({ where: { id: projectId }, data: { status: "scripted", globalStyle } }),
    ]);
  } catch (err) {
    const hasScenes = (await db.scene.count({ where: { projectId: projectId } })) > 0;
    await db.project.update({ where: { id: projectId }, data: { status: hasScenes ? "scripted" : "draft" } });
    throw err;
  }
}

registerHandler("script", handleScript);
