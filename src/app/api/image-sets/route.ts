import { z } from "zod";
import { brandError } from "@/lib/brand/respond";
import { resolveKitChoice } from "@/lib/brand/kits";
import { db } from "@/lib/db";
import { jsonError, requireApiKey, withUser } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";
import { PURPOSES, PURPOSE_LIST, type ImageAspect } from "@/lib/images/purposes";
import { listImageSets } from "@/lib/images/status";
import { LIMITS, normalizeImage, normalizeLogo, validateLogo, validateUpload } from "@/lib/project/upload";
import { deleteObject, imageSetKey, putObject } from "@/lib/storage";

const Data = z.object({
  purpose: z.enum(PURPOSE_LIST as ["post", "ad", "thumbnail"], { message: "Chọn loại ảnh" }),
  prompt: z.string().trim().min(3, "Mô tả ít nhất 3 ký tự").max(1000, "Mô tả tối đa 1000 ký tự"),
  aspectRatio: z.string(),
  count: z.number().int().min(3, "Số ảnh từ 3 đến 5").max(5, "Số ảnh từ 3 đến 5"),
  withText: z.boolean(),
  textPosition: z.enum(["tren", "giua", "duoi"], { message: "Vị trí chữ không hợp lệ" }),
  /** Absent = the default kit, null = none. */
  brandKitId: z.string().nullable().optional(),
  useLogo: z.boolean().default(true),
});

const KINDS = ["character", "product", "logo"] as const;
type Kind = (typeof KINDS)[number];
const LIMIT_MSG: Record<Kind, string> = { character: "Tối đa 2 ảnh nhân vật", product: "Tối đa 4 ảnh sản phẩm", logo: "Chỉ một logo" };

export const GET = (req: Request) => withUser(req, async (user) => Response.json({ sets: await listImageSets(user.id) }));

/** "Tạo ảnh": stores the set and its photos, then queues the ideas step. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const noKey = await requireApiKey(user.id);
    if (noKey) return noKey;

    const form = await req.formData().catch(() => null);
    if (!form) return jsonError("Dữ liệu không hợp lệ", 400);
    let raw: unknown;
    try {
      raw = JSON.parse(String(form.get("data") ?? ""));
    } catch {
      return jsonError("Dữ liệu không hợp lệ", 400);
    }
    const parsed = Data.safeParse(raw);
    if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ", 400);
    const data = parsed.data;
    if (!PURPOSES[data.purpose].aspects.includes(data.aspectRatio as ImageAspect)) return jsonError("Khổ ảnh không hợp với loại ảnh này", 400);

    let brandKitId: string | null;
    try {
      brandKitId = await resolveKitChoice(user.id, data.brandKitId);
    } catch (e) {
      return brandError(e);
    }

    // Check and shrink every photo before anything is stored.
    const files: { kind: Kind; body: Buffer; mime: string; order: number }[] = [];
    for (const kind of KINDS) {
      const list = form.getAll(kind).filter((f): f is File => f instanceof File);
      if (list.length > LIMITS[kind]) return jsonError(LIMIT_MSG[kind], 400);
      for (const [order, f] of list.entries()) {
        const bytes = Buffer.from(await f.arrayBuffer());
        const input = { name: f.name, mime: f.type, size: bytes.length, bytes };
        const check = kind === "logo" ? validateLogo(input) : validateUpload(input);
        if (!check.ok) return jsonError(check.message, 400);
        files.push(kind === "logo" ? { kind, body: await normalizeLogo(bytes), mime: "image/png", order } : { kind, body: await normalizeImage(bytes), mime: "image/jpeg", order });
      }
    }

    const set = await db.imageSet.create({
      data: { userId: user.id, purpose: data.purpose, prompt: data.prompt, aspectRatio: data.aspectRatio, count: data.count, withText: data.withText, textPosition: data.textPosition, brandKitId, useLogo: data.useLogo },
    });
    const stored: string[] = [];
    try {
      for (const f of files) {
        const storageKey = imageSetKey(user.id, set.id, `ref/${f.kind}-${f.order}.${f.mime === "image/png" ? "png" : "jpg"}`);
        await putObject(storageKey, f.body, f.mime);
        stored.push(storageKey);
        await db.imageSetAsset.create({ data: { setId: set.id, kind: f.kind, storageKey, mime: f.mime, order: f.order } });
      }
    } catch (err) {
      await db.imageSet.delete({ where: { id: set.id } }).catch(() => {});
      for (const key of stored) await deleteObject(key).catch(() => {});
      throw err;
    }
    await enqueue({ userId: user.id, imageSetId: set.id, type: "image_ideas" });
    return Response.json({ id: set.id });
  });
