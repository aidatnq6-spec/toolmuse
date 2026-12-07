import { db } from "@/lib/db";
import { getOwnedProject, jsonError, notFound, withUser } from "@/lib/http";
import { getProjectStatus } from "@/lib/project/status";
import { deleteObject, listOlderThan, projectKey } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

/** Full wizard status; the UI polls this every 3 s while anything is queued or running. */
export const GET = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const status = await getProjectStatus(user.id, (await params).id);
    return status ? Response.json(status) : notFound();
  });

/** Deletes a project for good: its rows (scenes, renders, jobs cascade) and every stored file. */
export const DELETE = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    // Checked in the same statement, so a job that starts meanwhile is not pulled from under the worker.
    const { count } = await db.project.deleteMany({
      where: {
        id: project.id,
        userId: user.id,
        // A contact sheet being cut is not work worth blocking for (the project's delete cascades through its renders to the job).
        jobs: { none: { status: { in: ["queued", "running"] }, type: { not: "render_sheet" } } },
        builds: { none: { status: { in: ["queued", "running"] } } },
      },
    });
    if (!count) return jsonError("Dự án đang được xử lý, vui lòng đợi xong rồi xóa", 409);
    try {
      const tomorrow = new Date(Date.now() + 86_400_000); // "older than tomorrow" = every file
      for (const key of await listOlderThan(projectKey(user.id, project.id, ""), tomorrow)) await deleteObject(key);
    } catch (err) {
      // The project is already gone for the user; leftover files only cost storage.
      console.error(`[projects] files of deleted project ${project.id} not fully removed:`, err);
    }
    return Response.json({ ok: true });
  });
