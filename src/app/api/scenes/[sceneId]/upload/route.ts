import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { db } from "@/lib/db";
import { getOwnedScene, jsonError, notFound, sceneMediaBusy, withUser } from "@/lib/http";
import { deleteObject, projectKey, putObject } from "@/lib/storage";
import { validateUpload } from "@/lib/project/upload";
import { ProjectConfigSchema } from "@/lib/project/options";

type Ctx = { params: Promise<{ sceneId: string }> };
const MAX_VIDEO = 100 * 1024 * 1024;

const isMp4 = (b: Buffer) => b.length >= 12 && b.subarray(4, 8).toString("latin1") === "ftyp";

/** The ↑ button on a scene: use your own image or video for that scene instead of generating one. */
export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const scene = await getOwnedScene(user.id, (await params).sceneId);
    if (!scene) return notFound();
    if (await sceneMediaBusy(scene)) return jsonError("Cảnh này đang được tạo hoặc đang ghép phim, vui lòng đợi", 409);
    const form = await req.formData().catch(() => null);
    const kind = form?.get("kind");
    const file = form?.get("file");
    if ((kind !== "image" && kind !== "video") || !(file instanceof File)) return jsonError("Thiếu file hoặc loại file", 400);
    const bytes = Buffer.from(await file.arrayBuffer());

    if (kind === "image") {
      const check = validateUpload({ name: file.name, mime: file.type, size: bytes.length, bytes });
      if (!check.ok) return jsonError(check.message, 400);
      const project = await db.project.findUniqueOrThrow({ where: { id: scene.projectId } });
      const cfg = ProjectConfigSchema.safeParse(project.config);
      const [w, h] = cfg.success && cfg.data.aspectRatio === "16:9" ? [1920, 1080] : [1080, 1920];
      const png = await sharp(bytes).rotate().resize(w, h, { fit: "cover", position: "attention" }).png().toBuffer();
      const key = projectKey(user.id, scene.projectId, `scenes/${scene.index}/image-${randomUUID()}.png`);
      await putObject(key, png, "image/png");
      if (scene.imageKey) await deleteObject(scene.imageKey).catch(() => {});
      await db.scene.update({ where: { id: scene.id }, data: { imageStatus: "done", imageKey: key, imageVia: null, videoStatus: "idle", videoVia: null, error: null } });
      return Response.json({ ok: true });
    }

    if (bytes.length > MAX_VIDEO) return jsonError("Video quá lớn (tối đa 100 MB)", 400);
    if (!isMp4(bytes)) return jsonError("Chỉ nhận video MP4 hoặc MOV", 400);
    const key = projectKey(user.id, scene.projectId, `scenes/${scene.index}/video-${randomUUID()}.mp4`);
    await putObject(key, bytes, "video/mp4");
    if (scene.videoKey) await deleteObject(scene.videoKey).catch(() => {});
    await db.scene.update({ where: { id: scene.id }, data: { videoStatus: "done", videoKey: key, videoVia: null, error: null } });
    return Response.json({ ok: true });
  });
