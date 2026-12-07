import { BUNDLED_FONTS } from "@/lib/brand/fonts";
import { brandResponse } from "@/lib/brand/respond";
import { createFont } from "@/lib/brand/uploads";
import type { FontDTO } from "@/lib/brand/view";
import { db } from "@/lib/db";
import { jsonError, withUser } from "@/lib/http";

export const GET = (req: Request) =>
  withUser(req, async (user) => {
    const rows = await db.brandFont.findMany({ where: { userId: user.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
    const uploaded: FontDTO[] = rows.map((f) => ({ id: f.id, family: f.family, fileName: f.fileName }));
    return Response.json({ bundled: BUNDLED_FONTS.map((f) => ({ id: f.id, family: f.family })), uploaded });
  });

export const POST = (req: Request) =>
  withUser(req, (user) =>
    brandResponse(async () => {
      const form = await req.formData().catch(() => null);
      const file = form?.get("file");
      if (!(file instanceof File)) return jsonError("Chưa chọn font", 400);
      const font = await createFont(user.id, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) });
      return Response.json({ id: font.id, family: font.family, fileName: font.fileName } satisfies FontDTO);
    }),
  );
