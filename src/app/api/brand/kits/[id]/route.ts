import { deleteKit, setDefaultKit, updateKit } from "@/lib/brand/kits";
import { brandResponse } from "@/lib/brand/respond";
import { jsonError, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** Edit a kit (full fields) and/or make it the default with `{ isDefault: true }`. */
export const PATCH = (req: Request, { params }: Ctx) =>
  withUser(req, (user) =>
    brandResponse(async () => {
      const { id } = await params;
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object") return jsonError("Dữ liệu không hợp lệ", 400);
      const { isDefault, ...fields } = body;
      const edits = Object.keys(fields).length > 0;
      if (!edits && isDefault !== true) return jsonError("Dữ liệu không hợp lệ", 400);
      if (edits) await updateKit(user.id, id, fields as Parameters<typeof updateKit>[2]);
      if (isDefault === true) await setDefaultKit(user.id, id);
      return Response.json({ ok: true });
    }),
  );

export const DELETE = (req: Request, { params }: Ctx) =>
  withUser(req, (user) =>
    brandResponse(async () => {
      await deleteKit(user.id, (await params).id);
      return Response.json({ ok: true });
    }),
  );
