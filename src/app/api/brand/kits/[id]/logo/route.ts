import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { UserError } from "@/lib/google/errors";
import { KIT_NOT_FOUND, brandResponse } from "@/lib/brand/respond";
import { jsonError, withUser } from "@/lib/http";
import { normalizeLogo, validateLogo } from "@/lib/project/upload";
import { brandKey, deleteObject, putObject } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

async function ownedKit(userId: string, id: string) {
  const kit = await db.brandKit.findFirst({ where: { id, userId } });
  if (!kit) throw new UserError(KIT_NOT_FOUND);
  return kit;
}

async function dropObject(key: string | null) {
  if (!key) return;
  try {
    await deleteObject(key);
  } catch (e) {
    console.error("brand logo delete failed", key, e instanceof Error ? e.message : e);
  }
}

export const POST = (req: Request, { params }: Ctx) =>
  withUser(req, (user) =>
    brandResponse(async () => {
      const kit = await ownedKit(user.id, (await params).id);
      const form = await req.formData().catch(() => null);
      const file = form?.get("file");
      if (!(file instanceof File)) return jsonError("Chưa chọn logo", 400);
      const bytes = Buffer.from(await file.arrayBuffer());
      const check = validateLogo({ name: file.name, mime: file.type, size: bytes.length, bytes });
      if (!check.ok) return jsonError(check.message, 400);

      const logoKey = brandKey(user.id, `kits/${kit.id}/logo-${randomUUID()}.png`);
      await putObject(logoKey, await normalizeLogo(bytes), "image/png");
      // Read the key again so a concurrent replacement still gets its old file deleted.
      const old = await db.$transaction(async (tx) => {
        const cur = await tx.brandKit.findFirst({ where: { id: kit.id, userId: user.id }, select: { logoKey: true } });
        if (!cur) return undefined;
        await tx.brandKit.update({ where: { id: kit.id }, data: { logoKey } });
        return cur.logoKey;
      });
      if (old === undefined) {
        await dropObject(logoKey);
        throw new UserError(KIT_NOT_FOUND);
      }
      await dropObject(old);
      return Response.json({ ok: true });
    }),
  );

export const DELETE = (req: Request, { params }: Ctx) =>
  withUser(req, (user) =>
    brandResponse(async () => {
      const kit = await ownedKit(user.id, (await params).id);
      await db.brandKit.update({ where: { id: kit.id }, data: { logoKey: null } });
      await dropObject(kit.logoKey);
      return Response.json({ ok: true });
    }),
  );
