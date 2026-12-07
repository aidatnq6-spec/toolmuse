import type { Post, Render } from "@/generated/prisma/client";
import { PLATFORMS, type Platform } from "@/lib/publish/platforms";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { buildFlowImagePrompt, buildFlowPrompt } from "@/lib/project/flow";
import { hasProduct, productCtx } from "@/lib/project/product";
import { speechBudget } from "@/lib/project/speech";
import { signedUrl } from "@/lib/storage";
import { getPublishTargets } from "@/lib/publish/settings";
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
  /** Set when Google refused and OpenRouter made the finished image. */
  imageVia?: "openrouter";
  videoStatus: StepStatus;
  videoUrl?: string;
  /** Set when Google refused and OpenRouter made the finished clip. */
  videoVia?: "openrouter";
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
  /** One row per channel the render was posted to, in TikTok, Fanpage, YouTube order. */
  posts: PostDTO[];
  /** Channels approving this render will post to (empty without Upload-Post set up). */
  publishTargets: Platform[];
  /** Contact sheet of the finished video (20 frames, click to seek); absent until the sheet job has made it. */
  sheet?: { url: string; cols: number; rows: number; times: number[] };
  /** True while the sheet is still being cut (a render_sheet job is queued or running), so the UI keeps polling. */
  sheetPending: boolean;
  createdAt: string;
};

export type PostDTO = {
  id: string;
  platform: Platform;
  status: StepStatus;
  visibility: "public" | "private" | null;
  url: string | null;
  error: string | null;
};

const postDTO = (p: Post): PostDTO => ({
  id: p.id,
  platform: p.platform,
  status: p.status,
  visibility: p.visibility === "public" || p.visibility === "private" ? p.visibility : null,
  url: p.url,
  error: p.error,
});

export type ProjectStatusDTO = {
  project: { id: string; title: string; status: string; config: Partial<ProjectConfig>; configValid: boolean; globalStyle: string; /** Name or product photo; per-scene "Có sản phẩm" only matters when true. */ hasProduct: boolean };
  /** The kit this project merges with; null = the plain look. */
  brandKit: { id: string; name: string; hasLogo: boolean; primary: string; accent: string } | null;
  /** Whether the user owns any kit (only looked up when the project has none, so the picker can word "no kit" correctly). */
  hasBrandKits?: boolean;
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

const SHEET_WAIT_MS = 15 * 60_000;

const sheetOf = async (r: Render): Promise<RenderDTO["sheet"]> => {
  const l = r.sheetLayout as { cols?: unknown; rows?: unknown; times?: unknown } | null;
  if (!r.sheetKey || !l || typeof l.cols !== "number" || typeof l.rows !== "number" || !Array.isArray(l.times)) return undefined;
  return { url: (await url(r.sheetKey))!, cols: l.cols, rows: l.rows, times: l.times as number[] };
};

/** One render as the UI shows it, with short-lived signed URLs (download named after the project). */
export const renderDTO = async (r: Render & { posts?: Post[] }, projectTitle: string, publishTargets: Platform[] = []): Promise<RenderDTO> => {
  const sheet = r.status === "done" ? await sheetOf(r) : undefined;
  // Jobs older than 15 minutes are not waited for: their message was probably lost and recovery is hours away.
  const since = new Date(Date.now() - SHEET_WAIT_MS);
  const sheetPending =
    r.status === "done" && !sheet && (await db.job.count({ where: { renderId: r.id, type: "render_sheet", status: { in: ["queued", "running"] }, createdAt: { gte: since } } })) > 0;
  return {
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
  posts: [...(r.posts ?? [])].sort((a, b) => PLATFORMS.indexOf(a.platform) - PLATFORMS.indexOf(b.platform)).map(postDTO),
  publishTargets,
  sheet,
  sheetPending,
  createdAt: r.createdAt.toISOString(),
  };
};

/** Everything the wizard needs, with short-lived signed URLs. Null if the project is not the user's. */
export async function getProjectStatus(userId: string, projectId: string): Promise<ProjectStatusDTO | null> {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    include: {
      assets: { orderBy: [{ kind: "asc" }, { order: "asc" }] },
      scenes: { orderBy: { index: "asc" } },
      renders: { orderBy: { createdAt: "desc" }, take: 5, include: { posts: true } },
      jobs: { where: { type: "script" }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!project) return null;
  const targets = getPublishTargets(userId);
  const parsed = ProjectConfigSchema.safeParse(project.config);
  // Upgraded (v1 → v2) so the Studio sidebar starts from the voice the project really uses.
  const config = (upgradeConfig(project.config ?? {}) ?? {}) as Partial<ProjectConfig>;
  const product = parsed.success ? productCtx(parsed.data, project.assets) : null;

  const kit = project.brandKitId
    ? await db.brandKit.findFirst({ where: { id: project.brandKitId, userId }, select: { id: true, name: true, logoKey: true, primary: true, accent: true } })
    : null;
  const hasBrandKits = kit ? true : (await db.brandKit.count({ where: { userId } })) > 0;

  return {
    project: { id: project.id, title: project.title, status: project.status, config, configValid: parsed.success, globalStyle: project.globalStyle, hasProduct: hasProduct(productCtx({ productName: config.productName ?? "" }, project.assets)) },
    brandKit: kit ? { id: kit.id, name: kit.name, hasLogo: !!kit.logoKey, primary: kit.primary, accent: kit.accent } : null,
    hasBrandKits,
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
        imageVia: s.imageStatus === "done" && s.imageVia === "openrouter" ? ("openrouter" as const) : undefined,
        videoStatus: s.videoStatus,
        videoUrl: s.videoStatus === "done" ? await url(s.videoKey) : undefined,
        videoVia: s.videoStatus === "done" && s.videoVia === "openrouter" ? ("openrouter" as const) : undefined,
        error: s.error ?? undefined,
      })),
    ),
    renders: await Promise.all(project.renders.map(async (r) => renderDTO(r, project.title, await targets))),
    scriptJob: project.jobs[0] ? { status: project.jobs[0].status, error: project.jobs[0].error ?? undefined } : null,
    costEstimate: parsed.success ? estimateVideoCost(parsed.data) : null,
    speechBudget: config.dialogue === false ? null : speechBudget(env.SCENE_SECONDS, config.speechRate ?? 1),
    mockMedia: env.MEDIA_MODE !== "google",
    mediaMode: env.MEDIA_MODE,
  };
}
