import { createKit } from "@/lib/brand/kits";
import { brandResponse } from "@/lib/brand/respond";
import { listKits } from "@/lib/brand/view";
import { jsonError, withUser } from "@/lib/http";

export const GET = (req: Request) => withUser(req, async (user) => Response.json({ kits: await listKits(user.id) }));

export const POST = (req: Request) =>
  withUser(req, (user) =>
    brandResponse(async () => {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object") return jsonError("Dữ liệu không hợp lệ", 400);
      const kit = await createKit(user.id, body);
      return Response.json({ id: kit.id });
    }),
  );
