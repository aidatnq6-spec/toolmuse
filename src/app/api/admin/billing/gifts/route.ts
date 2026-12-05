import { z } from "zod";
import { withAdmin } from "@/lib/admin/access";
import { giftDays } from "@/lib/billing/admin";
import { UserError } from "@/lib/google/errors";
import { jsonError } from "@/lib/http";

const Body = z.object({ email: z.string().min(1), days: z.number() });

/** Gives a registered user free days. */
export const POST = (req: Request) =>
  withAdmin(req, async (admin) => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu không hợp lệ", 400);
    try {
      return Response.json({ entitlement: await giftDays(body.data.email, body.data.days, admin.email) });
    } catch (e) {
      if (e instanceof UserError) return jsonError(e.userMessage, 400);
      throw e;
    }
  });
