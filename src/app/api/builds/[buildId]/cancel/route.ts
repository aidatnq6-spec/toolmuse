import { db } from "@/lib/db";
import { jsonError, notFound, withUser } from "@/lib/http";
import { CANCELLED, LOST_AFTER_MS } from "@/lib/build/status";
import { releaseProjects } from "@/lib/build/runner-builds";

type Ctx = { params: Promise<{ buildId: string }> };

/**
 * Stop a build: a waiting one at once; a running one when the build machine next reports in,
 * or at once if the build machine has been silent too long to ever report.
 */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const build = await db.build.findFirst({ where: { id: (await params).buildId, userId: user.id } });
    if (!build) return notFound();
    // An MCP build has no process for Muse to stop: it ends now, and Claude hears so at its next report.
    const runner = build.runnerId ? await db.runner.findUnique({ where: { id: build.runnerId }, select: { lastSeenAt: true } }) : null;
    const lost = !runner?.lastSeenAt || Date.now() - runner.lastSeenAt.getTime() > LOST_AFTER_MS;
    const now: ("queued" | "running")[] = build.status === "queued" ? ["queued"] : build.status === "running" && (lost || build.source === "mcp") ? ["running"] : [];
    if (now.length) {
      const { count } = await db.build.updateMany({ where: { id: build.id, status: { in: now } }, data: { status: "cancelled", error: CANCELLED, finishedAt: new Date() } });
      if (count) {
        await releaseProjects([build.projectId]);
        return Response.json({ ok: true });
      }
    }
    const { count } = await db.build.updateMany({ where: { id: build.id, status: "running" }, data: { cancelRequested: true } });
    return count ? Response.json({ ok: true }) : jsonError("Việc dựng đã kết thúc", 409);
  });
