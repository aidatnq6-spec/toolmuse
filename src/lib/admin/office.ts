import { db } from "@/lib/db";
import type { JobType } from "@/generated/prisma/client";

/** Where a project is in the pipeline. `changes` is counted in the review room; `draft` is in no room. */
export type Stage = "draft" | "script" | "image" | "video" | "render" | "review" | "changes" | "done";
export type RoomId = "script" | "image" | "video" | "render" | "review" | "done";
export const ROOM_IDS: RoomId[] = ["script", "image", "video", "render", "review", "done"];

export type StageInput = {
  status: "draft" | "scripting" | "scripted" | "rendering" | "done";
  scenes: { imageStatus: string; videoStatus: string }[];
  /** Newest render of any status: a queued/running one means the project is being merged. */
  latestRender: { status: string } | null;
  /** Newest finished render whose file still exists: its sign-off decides review/changes/done. */
  latestDone: { reviewStatus: "pending" | "approved" | "changes_requested" } | null;
};

export function projectStage(p: StageInput): Stage {
  if (p.status === "scripting") return "script";
  if (!p.scenes.length) {
    // A "Mẫu dựng" project has no scenes: the build machine sends the finished video straight in.
    if (!p.latestDone) return "draft";
    const r = p.latestDone.reviewStatus;
    return r === "pending" ? "review" : r === "approved" ? "done" : "changes";
  }
  // A scene with a clip is past the image step: Google Flow clips are uploaded without an image.
  if (p.scenes.some((s) => s.imageStatus !== "done" && s.videoStatus !== "done")) return "image";
  if (p.scenes.some((s) => s.videoStatus !== "done")) return "video";
  const busy = p.latestRender?.status === "queued" || p.latestRender?.status === "running";
  // A failed re-render doesn't undo an earlier finished video (same rule as the project list).
  if (busy || !p.latestDone) return "render";
  const r = p.latestDone.reviewStatus;
  return r === "pending" ? "review" : r === "approved" ? "done" : "changes";
}

export type FaultRoom = "script" | "image" | "video" | "render";
export type Fault = { room: FaultRoom; message: string; sceneIndex: number | null };
export type FaultInput = {
  status: StageInput["status"];
  scenes: { index: number; imageStatus: string; videoStatus: string; error: string | null }[];
  /** Newest script job, whatever its status. */
  scriptJob: { status: string; error: string | null; createdAt: Date } | null;
  latestRender: { status: string; error: string | null } | null;
  latestDone: { createdAt: Date } | null;
};

const NO_REASON = "Lỗi không xác định";

/** Failures that still need someone, earliest step first. Ones since retried or worked around don't count. */
export function projectFaults(p: FaultInput): Fault[] {
  const faults: Fault[] = [];
  const add = (room: FaultRoom, error: string | null, sceneIndex: number | null = null) =>
    faults.push({ room, message: error || NO_REASON, sceneIndex });

  const job = p.scriptJob;
  // A video finished after the failed script means the user carried on with the old script.
  if (job?.status === "failed" && p.status !== "scripting" && !(p.latestDone && p.latestDone.createdAt > job.createdAt)) add("script", job.error);
  // A scene with a clip no longer needs its image (Google Flow clips are uploaded without one).
  for (const s of p.scenes) if (s.imageStatus === "failed" && s.videoStatus !== "done") add("image", s.error, s.index);
  for (const s of p.scenes) if (s.videoStatus === "failed") add("video", s.error, s.index);
  // After a new script the scenes start over, so an old failed merge means nothing.
  if (p.latestRender?.status === "failed" && p.scenes.length && p.scenes.every((s) => s.videoStatus === "done")) add("render", p.latestRender.error);
  return faults;
}

/** "thuyhanh7286@gmail.com" → "thuy…@gmail.com": enough to tell users apart, not to contact them. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  return at < 0 ? `${email.slice(0, 4)}…` : `${email.slice(0, Math.min(4, at))}…${email.slice(at)}`;
}

export type WorkingJob = { jobId: string; userEmail: string; projectTitle: string; sceneIndex: number | null; startedAt: string };
export type OfficeRoom = {
  projectCount: number;
  /** Unresolved failures in this role's step. */
  errorCount: number;
  changesCount?: number;
  queued: number;
  working: WorkingJob[];
  /** scenesDone: scenes past this room's step (image or clip ready). */
  projects: { id: string; title: string; userEmail: string; mine: boolean; updatedAt: string; stage: Stage; scenesDone: number; scenesTotal: number }[];
};
/** One project that needs a person: something failed, or its video waits for sign-off. */
export type AttentionItem = {
  projectId: string;
  title: string;
  userEmail: string;
  /** Only the owner can open a project. */
  mine: boolean;
  kind: "error" | "review";
  message: string | null;
  sceneIndex: number | null;
  /** Further failures in the same project. */
  more: number;
  at: string;
};
export type OfficeSnapshot = { generatedAt: string; draftCount: number; attention: AttentionItem[]; rooms: Record<RoomId, OfficeRoom> };

const JOB_ROOM: Record<JobType, RoomId> = { script: "script", scene_image: "image", scene_video: "video", scene_audio: "video", render: "render", publish: "done", image_ideas: "image", image_gen: "image", image_text: "image", render_sheet: "render" };
const WINDOW_DAYS = 30;
const MAX_PROJECTS = 50;

/** The user's own projects that failed or wait for sign-off. */
export const userAttention = async (userId: string) => (await buildOfficeSnapshot(userId, undefined, userId)).attention;

/** One read-only picture of the whole system (or of one owner's projects) for the admin 3D office. No prompts, dialogue, keys or URLs. */
export async function buildOfficeSnapshot(viewerId: string | null, now = new Date(), ownerId?: string): Promise<OfficeSnapshot> {
  const [jobs, projects] = await Promise.all([
    db.job.findMany({
      where: { userId: ownerId, status: { in: ["running", "queued"] } },
      orderBy: [{ startedAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, type: true, status: true, startedAt: true, createdAt: true,
        user: { select: { email: true } }, project: { select: { title: true } }, scene: { select: { index: true } },
      },
    }),
    db.project.findMany({
      where: { userId: ownerId, updatedAt: { gte: new Date(now.getTime() - WINDOW_DAYS * 86_400_000) } },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true, title: true, status: true, updatedAt: true, userId: true,
        user: { select: { email: true } },
        scenes: { orderBy: { index: "asc" }, select: { index: true, imageStatus: true, videoStatus: true, error: true } },
        renders: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, error: true } },
        // When the newest failure happened (scenes keep no timestamp).
        jobs: { where: { status: "failed", finishedAt: { not: null } }, orderBy: { finishedAt: "desc" }, take: 1, select: { finishedAt: true } },
      },
    }),
  ]);

  // Newest finished render that still has its file, per project (a relation can't be selected twice above).
  const projectIds = projects.map((p) => p.id);
  const [finished, scripts] = await Promise.all([
    db.render.findMany({
      where: { projectId: { in: projectIds }, status: "done", outputKey: { not: null } },
      orderBy: [{ projectId: "asc" }, { createdAt: "desc" }],
      distinct: ["projectId"],
      select: { projectId: true, reviewStatus: true, createdAt: true },
    }),
    db.job.findMany({
      where: { projectId: { in: projectIds }, type: "script" },
      orderBy: [{ projectId: "asc" }, { createdAt: "desc" }],
      distinct: ["projectId"],
      select: { projectId: true, status: true, error: true, createdAt: true },
    }),
  ]);
  const latestDone = new Map(finished.map((r) => [r.projectId, r]));
  const latestScript = new Map(scripts.map((j) => [j.projectId, j]));

  const rooms = Object.fromEntries(
    ROOM_IDS.map((id) => [id, { projectCount: 0, errorCount: 0, queued: 0, working: [], projects: [], ...(id === "review" ? { changesCount: 0 } : {}) }]),
  ) as unknown as Record<RoomId, OfficeRoom>;

  for (const j of jobs) {
    const room = rooms[JOB_ROOM[j.type]];
    if (j.status === "queued") {
      room.queued++;
      continue;
    }
    room.working.push({
      jobId: j.id,
      userEmail: maskEmail(j.user.email),
      projectTitle: j.project?.title ?? "Bộ ảnh",
      sceneIndex: j.scene?.index ?? null,
      startedAt: (j.startedAt ?? j.createdAt).toISOString(),
    });
  }

  let draftCount = 0;
  const attention: AttentionItem[] = [];
  for (const p of projects) {
    const done = latestDone.get(p.id) ?? null;
    const latestRender = p.renders[0] ?? null;
    const stage = projectStage({ status: p.status, scenes: p.scenes, latestRender, latestDone: done });
    const faults = projectFaults({ status: p.status, scenes: p.scenes, scriptJob: latestScript.get(p.id) ?? null, latestRender, latestDone: done });
    for (const f of faults) rooms[f.room].errorCount++;
    if (faults.length || stage === "review") {
      const at = faults.length ? p.jobs[0]?.finishedAt : done?.createdAt;
      attention.push({
        projectId: p.id,
        title: p.title,
        userEmail: maskEmail(p.user.email),
        mine: p.userId === viewerId,
        kind: faults.length ? "error" : "review",
        message: faults[0]?.message ?? null,
        sceneIndex: faults[0]?.sceneIndex ?? null,
        more: Math.max(0, faults.length - 1),
        at: (at ?? p.updatedAt).toISOString(),
      });
    }
    if (stage === "draft") {
      draftCount++;
      continue;
    }
    const room = rooms[stage === "changes" ? "review" : stage];
    if (stage === "changes") room.changesCount!++;
    else room.projectCount++;
    // Already newest first; the side panel needs no more than this.
    if (room.projects.length < MAX_PROJECTS) {
      room.projects.push({
        id: p.id,
        title: p.title,
        userEmail: maskEmail(p.user.email),
        mine: p.userId === viewerId,
        updatedAt: p.updatedAt.toISOString(),
        stage,
        scenesDone: p.scenes.filter((s) => s.videoStatus === "done" || (stage === "image" && s.imageStatus === "done")).length,
        scenesTotal: p.scenes.length,
      });
    }
  }

  attention.sort((a, b) => (a.kind === b.kind ? b.at.localeCompare(a.at) : a.kind === "error" ? -1 : 1));
  return { generatedAt: now.toISOString(), draftCount, attention, rooms };
}
