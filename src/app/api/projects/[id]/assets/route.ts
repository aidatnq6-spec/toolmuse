import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { getOwnedProject, jsonError, notFound, withUser } from "@/lib/http";
import { deleteObject, projectKey, putObject } from "@/lib/storage";
import { LIMITS, normalizeImage, validateMusic, validateUpload, normalizeLogo, validateLogo } from "@/lib/project/upload";

type Ctx = { params: Promise<{ id: string }> };
const KINDS = ["character", "product", "music", "logo"] as const;
type Kind = (typeof KINDS)[number];
const LIMIT_MSG = { character: "Tối đa 2 ảnh nhân vật", product: "Tối đa 4 ảnh sản phẩm" } as const;

export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();

    const form = await req.formData().catch(() => null);
    const kind = form?.get("kind") as Kind | null;
    const file = form?.get("file");
    if (!kind || !KINDS.includes(kind) || !(file instanceof File)) return jsonError("Thiếu file hoặc loại file", 400);

    const bytes = Buffer.from(await file.arrayBuffer());
    const input = { name: file.name, mime: file.type, size: bytes.length, bytes };
    const check = kind === "music" ? validateMusic(input) : kind === "logo" ? validateLogo(input) : validateUpload(input);
    const single = kind === "music" || kind === "logo"; // one per project, a new upload replaces it
    if (!check.ok) return jsonError(check.message, 400);

    const existing = await db.asset.findMany({ where: { projectId: project.id, kind } });
    if (!single && existing.length >= LIMITS[kind]) return jsonError(LIMIT_MSG[kind as "character" | "product"], 400);

    const body = kind === "music" ? bytes : kind === "logo" ? await normalizeLogo(bytes) : await normalizeImage(bytes);
    const mime = kind === "music" || kind === "logo" ? check.mime : "image/jpeg";
    const ext = kind === "music" ? (mime === "audio/wav" ? "wav" : mime === "audio/mp4" ? "m4a" : "mp3") : kind === "logo" ? "png" : "jpg";
    const storageKey = projectKey(user.id, project.id, `${kind}/${randomUUID()}.${ext}`);
    await putObject(storageKey, body, mime);

    if (single) {
      for (const old of existing) await deleteObject(old.storageKey).catch(() => {});
      await db.asset.deleteMany({ where: { projectId: project.id, kind } });
    }
    const order = single ? 0 : Math.max(-1, ...existing.map((a) => a.order)) + 1;
    const asset = await db.asset.create({ data: { projectId: project.id, kind, storageKey, mime, order } });
    await db.project.update({ where: { id: project.id }, data: { updatedAt: new Date() } });
    return Response.json({ id: asset.id, kind, order });
  });

export const DELETE = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const assetId = new URL(req.url).searchParams.get("assetId") ?? "";
    const asset = await db.asset.findFirst({ where: { id: assetId, projectId: project.id } });
    if (!asset) return notFound();
    await deleteObject(asset.storageKey).catch(() => {});
    await db.asset.delete({ where: { id: asset.id } });
    return Response.json({ ok: true });
  });
