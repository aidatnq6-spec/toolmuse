import { db } from "@/lib/db";
import { notFound, withUser } from "@/lib/http";
import { orderView } from "@/lib/billing/orders";

type Ctx = { params: Promise<{ id: string }> };

/** One of my orders: the Thuê bao page polls this until it is paid. */
export const GET = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const order = await db.order.findFirst({ where: { id: (await params).id, userId: user.id }, include: { plan: { select: { name: true } } } });
    return order ? Response.json(orderView(order)) : notFound();
  });
