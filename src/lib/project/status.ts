import type { Render } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { buildFlowImagePrompt, buildFlowPrompt } from "@/lib/project/flow";
import { hasProduct, productCtx } from "@/lib/project/product";
import { speechBudget } from "@/lib/project/speech";
import { signedUrl } from "@/lib/storage";
import { ProjectConfigSchema, estimateVideoCost, upgradeConfig, type ProjectConfig } from "@/lib/project/options";

export type StepStatus = "idle" | "queued" | "running" | "done" | "failed";

export type SceneDTO = {
  id: string;
  index: number;
  title: string;
  hasProduct: boolean;
  muteOnMerge: boolean;
  /** Ready-to-paste prompt for making this scene's clip by hand in Google Flow (null until the config is complete). */
  flowPrompt: string | null;
  /** Prompt for making this scene's still image in Google Flow. */
  flowImagePrompt: string | null;
  description: string;
  camera: string;
  action: string;
  dialogue: string;
  imageStatus: StepStatus;
  imageUrl?: string;
  videoStatus: StepStatus;
  videoUrl?: string;
  error?: string;
};

export type RenderDTO = {
  id: string;
  status: StepStatus;
  videoUrl?: string;
  downloadUrl?: string;
  caption: string | null;
  hashtags: string[];
  error?: string;
  progress: number;
  progressText?: string;
  expired: boolean;
  /** Sign-off before posting (only shown once the render is done). */
  review: { status: "pending" | "approved" | "changes_requested"; note: string | null; reviewedAt: string | null };
  createdAt: string;
};

export type ProjectStatusDTO = {
  project: { id: string; title: string; status: string; config: Partial<ProjectConfig>; configValid: boolean; globalStyle: string; /** Name or product photo; per-scene "Có sản phẩm" only matters when true. */ hasProduct: boolean };
  assets: { id: string; kind: "character" | "product" | "music" | "logo" | "reference"; order: number; url: string }[];
  scenes: SceneDTO[];
  renders: RenderDTO[];
  scriptJob: { status: StepStatus; error?: string } | null;
  costEstimate: { seconds: number; note: string } | null;
  /** Most syllables a scene's line may have before its end gets swallowed; null when the video has no dialogue. */
  speechBudget: number | null;
  /** Test mode: scene images/videos are made locally, not by Google. */
  mockMedia: boolean;
  mediaMode: "google" | "mock" | "offline";
};

const url = (key: string | null | undefined, name?: string) => (key ? signedUrl(key, 3600, name) : Promise.resolve(undefined));

const slug = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "video";

/** One render as the UI shows it, with short-lived signed URLs (download named after the project). */
export const renderDTO = async (r: Render, projectTitle: string): Promise<RenderDTO> => ({
  id: r.id,
  status: r.status,
  videoUrl: r.status === "done" ? await url(r.outputKey) : undefined,
  downloadUrl: r.status === "done" ? await url(r.outputKey, `${slug(projectTitle)}.mp4`) : undefined,
  caption: r.caption,
  hashtags: r.hashtags,
  error: r.error ?? undefined,
  progress: r.progress,
  progressText: r.progressText ?? undefined,
  expired: r.status === "done" && !r.outputKey,
  review: { status: r.reviewStatus, note: r.reviewNote, reviewedAt: r.reviewedAt?.toISOString() ?? null },
  createdAt: r.createdAt.toISOString(),
});

/** Everything the wizard needs, with short-lived signed URLs. Null if the project is not the user's. */
export async function getProjectStatus(userId: string, projectId: string): Promise<ProjectStatusDTO | null> {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    include: {
      assets: { orderBy: [{ kind: "asc" }, { order: "asc" }] },
      scenes: { orderBy: { index: "asc" } },
      renders: { orderBy: { createdAt: "desc" }, take: 5 },
      jobs: { where: { type: "script" }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!project) return null;
  const parsed = ProjectConfigSchema.safeParse(project.config);
  // Upgraded (v1 → v2) so the Studio sidebar starts from the voice the project really uses.
  const config = (upgradeConfig(project.config ?? {}) ?? {}) as Partial<ProjectConfig>;
  const product = parsed.success ? productCtx(parsed.data, project.assets) : null;

  return {
    project: { id: project.id, title: project.title, status: project.status, config, configValid: parsed.success, globalStyle: project.globalStyle, hasProduct: hasProduct(productCtx({ productName: config.productName ?? "" }, project.assets)) },
    assets: await Promise.all(
      project.assets.map(async (a) => ({ id: a.id, kind: a.kind, order: a.order, url: (await url(a.storageKey))! })),
    ),
    scenes: await Promise.all(
      project.scenes.map(async (s) => ({
        id: s.id,
        index: s.index,
        title: s.title,
        hasProduct: s.hasProduct,
        muteOnMerge: s.muteOnMerge,
        flowPrompt: parsed.success ? buildFlowPrompt(s, parsed.data, project.globalStyle, env.SCENE_SECONDS, product!) : null,
        flowImagePrompt: parsed.success ? buildFlowImagePrompt(s, parsed.data, project.globalStyle, product!) : null,
        description: s.description,
        camera: s.camera,
        action: s.action,
        dialogue: s.dialogue,
        imageStatus: s.imageStatus,
        imageUrl: s.imageStatus === "done" ? await url(s.imageKey) : undefined,
        videoStatus: s.videoStatus,
        videoUrl: s.videoStatus === "done" ? await url(s.videoKey) : undefined,
        error: s.error ?? undefined,
      })),
    ),
    renders: await Promise.all(project.renders.map((r) => renderDTO(r, project.title))),
    scriptJob: project.jobs[0] ? { status: project.jobs[0].status, error: project.jobs[0].error ?? undefined } : null,
    costEstimate: parsed.success ? estimateVideoCost(parsed.data) : null,
    speechBudget: config.dialogue === false ? null : speechBudget(env.SCENE_SECONDS, config.speechRate ?? 1),
    mockMedia: env.MEDIA_MODE !== "google",
    mediaMode: env.MEDIA_MODE,
  };
}
