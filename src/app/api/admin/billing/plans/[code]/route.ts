import { z } from "zod";
import { withAdmin } from "@/lib/admin/access";
import { updatePlan } from "@/lib/billing/admin";
import { UserError } from "@/lib/google/errors";
import { jsonError } from "@/lib/http";

const Body = z.object({ priceVnd: z.number().optional(), days: z.number().optional(), enabled: z.boolean().optional() });

export const PATCH = (req: Request, { params }: { params: Promise<{ code: string }> }) =>
  withAdmin(req, async () => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu không hợp lệ", 400);
    try {
      return Response.json({ plan: await updatePlan((await params).code, body.data) });
    } catch (e) {
      if (e instanceof UserError) return jsonError(e.userMessage, 400);
      throw e;
    }
  });
