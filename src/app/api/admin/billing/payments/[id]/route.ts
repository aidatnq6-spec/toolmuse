import { z } from "zod";
import { withAdmin } from "@/lib/admin/access";
import { resolvePayment } from "@/lib/billing/admin";
import { UserError } from "@/lib/google/errors";
import { jsonError } from "@/lib/http";

const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("assign"), email: z.string().min(1), orderId: z.string().optional(), planCode: z.string().optional(), days: z.number().optional() }),
  z.object({ kind: z.literal("refunded"), note: z.string().max(500).optional() }),
  z.object({ kind: z.literal("ignored"), note: z.string().max(500).optional() }),
]);

/** Settles one payment that is waiting for a human. */
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  withAdmin(req, async (admin) => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu không hợp lệ", 400);
    try {
      return Response.json({ payment: await resolvePayment((await params).id, admin.email, body.data) });
    } catch (e) {
      if (e instanceof UserError) return jsonError(e.userMessage, 400);
      throw e;
    }
  });
