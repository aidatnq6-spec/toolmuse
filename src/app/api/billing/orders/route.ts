import { z } from "zod";
import { jsonError, withUser } from "@/lib/http";
import { UserError } from "@/lib/google/errors";
import { createOrder } from "@/lib/billing/orders";
import { bankConfigured } from "@/lib/billing/plans";

const Body = z.object({ plan: z.string().min(1).max(20) });

/** A new order with its transfer code and QR. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu không hợp lệ", 400);
    if (!bankConfigured()) return jsonError("Chưa cấu hình thanh toán", 400);
    try {
      return Response.json(await createOrder(user.id, body.data.plan));
    } catch (e) {
      if (e instanceof UserError) return jsonError(e.userMessage, 400);
      throw e;
    }
  });
