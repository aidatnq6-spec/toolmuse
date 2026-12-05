import { db } from "@/lib/db";
import { renderDTO, type RenderDTO } from "@/lib/project/status";

/** A runner that has not called in for this long is shown as off. Heartbeats come every 30 s. */
export const ONLINE_WINDOW_MS = 90_000;

export const runnerOnline = (lastSeenAt: Date | null, now = new Date()) =>
  !!lastSeenAt && now.getTime() - lastSeenAt.getTime() <= ONLINE_WINDOW_MS;

export const RESTARTED = "Máy dựng khởi động lại giữa chừng, vui lòng gửi lại";

export const CANCELLED = "Đã dừng theo yêu cầu";
export const LOG_LINES = 200;
export const LOG_LINE_CHARS = 300;

/** `log` plus `more`, each line cut to LOG_LINE_CHARS, keeping the last LOG_LINES. */
export const appendLog = (log: string[], more: string[]) => [...log, ...more.map((l) => l.slice(0, LOG_LINE_CHARS))].slice(-LOG_LINES);

/** A running build whose machine has been silent this long is shown as lost. */
export const LOST_AFTER_MS = 5 * 60_000;
/** Log lines shown on the project page. */
export const VIEW_LOG_LINES = 30;

export type BuildViewDTO = {
  project: { id: string; title: string };
  build: {
    id: string;
    templateId: string;
    templateName: string;
    status: "queued" | "running" | "done" | "failed" | "cancelled";
    step: string | null;
    log: string[];
    error: string | null;
    cancelRequested: boolean;
    startedAt: string | null;
    finishedAt: string | null;
    /** Running, but the build machine has not reported in for LOST_AFTER_MS. */
    runnerLost: boolean;
  };
  runnerOnline: boolean;
  render: RenderDTO | null;
};

/** The project's latest build as its page shows it. Null if the project is not the user's or has no build. */
export async function getBuildView(userId: string, projectId: string, now = new Date()): Promise<BuildViewDTO | null> {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    include: { builds: { orderBy: { createdAt: "desc" }, take: 1, include: { runner: true } } },
  });
  const build = project?.builds[0];
  if (!project || !build) return null;
  const runner = build.runner ?? (await db.runner.findUnique({ where: { userId } }));
  const lastSeen = runner?.lastSeenAt ?? null;
  const render = build.renderId ? await db.render.findUnique({ where: { id: build.renderId } }) : null;
  return {
    project: { id: project.id, title: project.title },
    build: {
      id: build.id,
      templateId: build.templateId,
      templateName: build.templateName,
      status: build.status,
      step: build.step,
      log: build.log.slice(-VIEW_LOG_LINES),
      error: build.error,
      cancelRequested: build.cancelRequested,
      startedAt: build.startedAt?.toISOString() ?? null,
      finishedAt: build.finishedAt?.toISOString() ?? null,
      runnerLost: build.status === "running" && (!lastSeen || now.getTime() - lastSeen.getTime() > LOST_AFTER_MS),
    },
    runnerOnline: runnerOnline(lastSeen, now),
    render: render ? await renderDTO(render, project.title) : null,
  };
}
