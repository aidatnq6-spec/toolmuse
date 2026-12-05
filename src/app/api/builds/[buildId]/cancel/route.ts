import { db } from "@/lib/db";
import { jsonError, notFound, withUser } from "@/lib/http";
import { CANCELLED } from "@/lib/build/status";

type Ctx = { params: Promise<{ buildId: string }> };

/** Stop a build: a waiting one at once; a running one when the build machine next reports in. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const build = await db.build.findFirst({ where: { id: (await params).buildId, userId: user.id } });
    if (!build) return notFound();
    if (build.status === "queued") {
      const { count } = await db.build.updateMany({ where: { id: build.id, status: "queued" }, data: { status: "cancelled", error: CANCELLED, finishedAt: new Date() } });
      if (count) {
        await db.project.updateMany({ where: { id: build.projectId, status: "rendering" }, data: { status: "draft" } });
        return Response.json({ ok: true });
      }
    }
    const { count } = await db.build.updateMany({ where: { id: build.id, status: "running" }, data: { cancelRequested: true } });
    return count ? Response.json({ ok: true }) : jsonError("Việc dựng đã kết thúc", 409);
  });
