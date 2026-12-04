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
  if (!p.scenes.length) return "draft";
  // A scene with a clip is past the image step: Google Flow clips are uploaded without an image.
  if (p.scenes.some((s) => s.imageStatus !== "done" && s.videoStatus !== "done")) return "image";
  if (p.scenes.some((s) => s.videoStatus !== "done")) return "video";
  const busy = p.latestRender?.status === "queued" || p.latestRender?.status === "running";
  // A failed re-render doesn't undo an earlier finished video (same rule as the project list).
  if (busy || !p.latestDone) return "render";
  const r = p.latestDone.reviewStatus;
  return r === "pending" ? "review" : r === "approved" ? "done" : "changes";
}

/** "thuyhanh7286@gmail.com" → "thuy…@gmail.com": enough to tell users apart, not to contact them. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  return at < 0 ? `${email.slice(0, 4)}…` : `${email.slice(0, Math.min(4, at))}…${email.slice(at)}`;
}

export type WorkingJob = { jobId: string; userEmail: string; projectTitle: string; sceneIndex: number | null; startedAt: string };
export type OfficeRoom = {
  projectCount: number;
  changesCount?: number;
  queued: number;
  working: WorkingJob[];
  projects: { id: string; title: string; userEmail: string; updatedAt: string; stage: Stage }[];
};
export type OfficeSnapshot = { generatedAt: string; draftCount: number; rooms: Record<RoomId, OfficeRoom> };

const JOB_ROOM: Record<JobType, RoomId> = { script: "script", scene_image: "image", scene_video: "video", scene_audio: "video", render: "render" };
const WINDOW_DAYS = 30;
const MAX_PROJECTS = 50;

/** One read-only picture of the whole system for the admin 3D office. No prompts, dialogue, keys or URLs. */
export async function buildOfficeSnapshot(now = new Date()): Promise<OfficeSnapshot> {
  const [jobs, projects] = await Promise.all([
    db.job.findMany({
      where: { status: { in: ["running", "queued"] } },
      orderBy: [{ startedAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, type: true, status: true, startedAt: true, createdAt: true,
        user: { select: { email: true } }, project: { select: { title: true } }, scene: { select: { index: true } },
      },
    }),
    db.project.findMany({
      where: { updatedAt: { gte: new Date(now.getTime() - WINDOW_DAYS * 86_400_000) } },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true, title: true, status: true, updatedAt: true,
        user: { select: { email: true } },
        scenes: { select: { imageStatus: true, videoStatus: true } },
        renders: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } },
      },
    }),
  ]);

  // Newest finished render that still has its file, per project (a relation can't be selected twice above).
  const finished = await db.render.findMany({
    where: { projectId: { in: projects.map((p) => p.id) }, status: "done", outputKey: { not: null } },
    orderBy: [{ projectId: "asc" }, { createdAt: "desc" }],
    distinct: ["projectId"],
    select: { projectId: true, reviewStatus: true },
  });
  const latestDone = new Map(finished.map((r) => [r.projectId, r]));

  const rooms = Object.fromEntries(
    ROOM_IDS.map((id) => [id, { projectCount: 0, queued: 0, working: [], projects: [], ...(id === "review" ? { changesCount: 0 } : {}) }]),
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
      projectTitle: j.project.title,
      sceneIndex: j.scene?.index ?? null,
      startedAt: (j.startedAt ?? j.createdAt).toISOString(),
    });
  }

  let draftCount = 0;
  for (const p of projects) {
    const stage = projectStage({ status: p.status, scenes: p.scenes, latestRender: p.renders[0] ?? null, latestDone: latestDone.get(p.id) ?? null });
    if (stage === "draft") {
      draftCount++;
      continue;
    }
    const room = rooms[stage === "changes" ? "review" : stage];
    if (stage === "changes") room.changesCount!++;
    else room.projectCount++;
    // Already newest first; the side panel needs no more than this.
    if (room.projects.length < MAX_PROJECTS) {
      room.projects.push({ id: p.id, title: p.title, userEmail: maskEmail(p.user.email), updatedAt: p.updatedAt.toISOString(), stage });
    }
  }

  return { generatedAt: now.toISOString(), draftCount, rooms };
}
