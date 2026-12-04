import { db } from "@/lib/db";
import { getOwnedProject, jsonError, notFound, withUser, requireApiKey } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";
import { RenderSettingsSchema } from "@/lib/media/subtitles";

type Ctx = { params: Promise<{ id: string }> };

/** "Ghép phim": queue a merge of all scene videos with the given settings. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const noKey = await requireApiKey(user.id);
    if (noKey) return noKey;

    const parsed = RenderSettingsSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return jsonError("Thiết lập ghép phim không hợp lệ", 400);
    const settings = parsed.data;
    if (settings.musicAssetId) {
      const music = await db.asset.findFirst({ where: { id: settings.musicAssetId, projectId: project.id, kind: "music" } });
      if (!music) return jsonError("Không tìm thấy nhạc nền", 400);
    }
    if (settings.logoAssetId) {
      const logo = await db.asset.findFirst({ where: { id: settings.logoAssetId, projectId: project.id, kind: "logo" } });
      if (!logo) return jsonError("Không tìm thấy logo", 400);
    }

    const scenes = await db.scene.findMany({ where: { projectId: project.id } });
    if (!scenes.length || scenes.some((s) => s.videoStatus !== "done" || !s.videoKey))
      return jsonError("Còn cảnh chưa có video, hãy tạo video cho tất cả cảnh", 409);

    const pending = await db.render.count({ where: { projectId: project.id, status: { in: ["queued", "running"] } } });
    if (pending) return jsonError("Đang ghép phim, vui lòng đợi", 409);

    const render = await db.render.create({ data: { projectId: project.id, settings, status: "queued" } });
    await db.project.update({ where: { id: project.id }, data: { status: "rendering" } });
    await enqueue({ userId: user.id, projectId: project.id, type: "render" });
    return Response.json({ renderId: render.id });
  });
