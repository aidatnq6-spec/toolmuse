import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, notFound, withUser } from "@/lib/http";
import { editableTemplate } from "@/lib/library/templates";
import { deleteObject } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ enabled: z.boolean().optional(), currentVersionId: z.string().min(1).optional() });

/** Switch a template on/off, or pick which version is current (roll back). */
export const PATCH = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const t = await editableTemplate(user, (await params).id);
    if (!t) return notFound();
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu không hợp lệ", 400);
    const { enabled, currentVersionId } = body.data;
    if (currentVersionId && !t.versions.some((v) => v.id === currentVersionId)) return jsonError("Phiên bản không thuộc mẫu này", 400);
    await db.template.update({ where: { id: t.id }, data: { ...(enabled !== undefined ? { enabled } : {}), ...(currentVersionId ? { currentVersionId } : {}) } });
    return Response.json({ ok: true });
  });

/** Delete one of my own templates and its zips. Shared templates are only switched off. Builds already made keep their record. */
export const DELETE = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const t = await editableTemplate(user, (await params).id);
    if (!t || t.ownerUserId !== user.id) return notFound();
    for (const v of t.versions) await deleteObject(v.key).catch(() => {});
    await db.template.delete({ where: { id: t.id } });
    return Response.json({ ok: true });
  });
