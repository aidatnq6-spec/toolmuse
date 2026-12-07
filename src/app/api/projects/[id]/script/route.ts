import { z } from "zod";
import { db } from "@/lib/db";
import { getOwnedProject, jsonError, notFound, requireApiKey, withUser } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";
import { ProjectConfigSchema } from "@/lib/project/options";
import { checkInputs } from "@/lib/project/upload";

type Ctx = { params: Promise<{ id: string }> };

/** Start (or redo) script generation. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const config = ProjectConfigSchema.safeParse(project.config);
    if (!config.success) return jsonError("Hãy hoàn tất phần cấu hình trước", 400);

    const assets = await db.asset.findMany({ where: { projectId: project.id }, select: { kind: true } });
    const inputError = checkInputs(config.data, assets);
    if (inputError) return jsonError(inputError, 400);

    const noKey = await requireApiKey(user.id);
    if (noKey) return noKey;

    const pending = await db.job.findMany({
      where: { projectId: project.id, status: { in: ["queued", "running"] }, type: { not: "render_sheet" } },
      select: { type: true },
    });
    if (pending.some((j) => j.type === "script")) return jsonError("Đang lập kịch bản, vui lòng đợi", 409);
    // Re-scripting deletes scenes; never do it while paid image/video/render work is in flight.
    if (pending.length) return jsonError("Đang tạo ảnh/video, vui lòng đợi xong rồi lập lại kịch bản", 409);

    await db.project.update({ where: { id: project.id }, data: { status: "scripting" } });
    let jobId: string;
    try {
      jobId = await enqueue({ userId: user.id, projectId: project.id, type: "script" });
    } catch (err) {
      // Without a job nothing would ever move the project out of "scripting".
      await db.project.update({ where: { id: project.id }, data: { status: project.status } });
      throw err;
    }
    return Response.json({ jobId });
  });

const Edit = z.object({
  scenes: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().trim().max(120).optional(),
        description: z.string().trim().min(1, "Mô tả cảnh không được để trống").max(2000),
        camera: z.string().trim().max(300),
        action: z.string().trim().max(1000),
        dialogue: z.string().trim().max(1000),
      }),
    )
    .min(1),
});

/** Save user edits; any changed scene must regenerate its image and video. */
export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const parsed = Edit.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ", 400);

    const current = new Map(
      (await db.scene.findMany({ where: { projectId: project.id } })).map((s) => [s.id, s]),
    );
    const updates = [];
    for (const edit of parsed.data.scenes) {
      const scene = current.get(edit.id);
      if (!scene) return notFound();
      const changed = (["description", "camera", "action", "dialogue"] as const).some((f) => scene[f] !== edit[f]);
      const titleChanged = edit.title !== undefined && edit.title !== scene.title;
      if (!changed) {
        // A new title alone never invalidates the scene's image or video.
        if (titleChanged) updates.push(db.scene.update({ where: { id: scene.id }, data: { title: edit.title } }));
        continue;
      }
      const visualChanged = scene.description !== edit.description || scene.camera !== edit.camera || scene.action !== edit.action;
      updates.push(
        db.scene.update({
          where: { id: scene.id },
          data: {
            ...(titleChanged ? { title: edit.title } : {}),
            description: edit.description,
            camera: edit.camera,
            action: edit.action,
            dialogue: edit.dialogue,
            ...(visualChanged ? { imageStatus: "idle" as const } : {}),
            videoStatus: "idle",
            audioKey: null,
            error: null,
          },
        }),
      );
    }
    await db.$transaction(updates);
    return Response.json({ ok: true, changed: updates.length });
  });
