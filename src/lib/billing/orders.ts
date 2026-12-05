import { randomInt } from "node:crypto";
import type { Order, Plan } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { UserError } from "@/lib/google/errors";
import { libraryAccess, type Access } from "@/lib/billing/entitlements";
import { bankConfigured, MAX_PENDING_ORDERS, ORDER_TTL_MS } from "@/lib/billing/plans";

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** "MUSE" + 6 characters nobody misreads (no 0/O/1/I/L): what the customer types as the transfer content. */
export function newOrderCode(): string {
  let s = "MUSE";
  for (let i = 0; i < 6; i++) s += CODE_CHARS[randomInt(CODE_CHARS.length)];
  return s;
}

/** VietQR image (SePay's documented host) that fills in account, amount and content for the customer's bank app. */
export function qrUrl(amountVnd: number, code: string): string {
  const q = new URLSearchParams({ acc: env.BANK_ACCOUNT ?? "", bank: env.BANK_CODE ?? "", amount: String(amountVnd), des: code, template: "compact" });
  return `https://vietqr.app/img?${q}`;
}

export type OrderView = {
  id: string;
  code: string;
  plan: string;
  amountVnd: number;
  status: string;
  expiresAt: string;
  qrUrl: string;
  bank: { code: string; account: string; holder: string };
};

/** An order as the customer sees it; an unpaid order past its 24 hours shows as "expired" (never stored). */
export function orderView(order: Order & { plan: Pick<Plan, "name"> }, now = new Date()): OrderView {
  const status = order.status === "pending" && order.expiresAt <= now ? "expired" : order.status;
  return {
    id: order.id,
    code: order.code,
    plan: order.plan.name,
    amountVnd: order.amountVnd,
    status,
    expiresAt: order.expiresAt.toISOString(),
    qrUrl: qrUrl(order.amountVnd, order.code),
    bank: { code: env.BANK_CODE ?? "", account: env.BANK_ACCOUNT ?? "", holder: env.BANK_HOLDER ?? "" },
  };
}

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "P2002";

/** A new order for a plan, at today's price. Keeps at most 3 pending orders per user by cancelling the oldest. */
export async function createOrder(userId: string, planCode: string, now = new Date()): Promise<OrderView> {
  const plan = await db.plan.findUnique({ where: { code: planCode } });
  if (!plan || !plan.enabled) throw new UserError("Gói không hợp lệ");
  const pending = await db.order.findMany({ where: { userId, status: "pending" }, orderBy: { createdAt: "asc" }, select: { id: true } });
  const extra = pending.length - (MAX_PENDING_ORDERS - 1);
  if (extra > 0) await db.order.updateMany({ where: { id: { in: pending.slice(0, extra).map((o) => o.id) } }, data: { status: "cancelled" } });
  for (let attempt = 0; ; attempt++) {
    try {
      const order = await db.order.create({
        data: { userId, planId: plan.id, code: newOrderCode(), amountVnd: plan.priceVnd, days: plan.days, createdAt: now, expiresAt: new Date(now.getTime() + ORDER_TTL_MS) },
        include: { plan: { select: { name: true } } },
      });
      return orderView(order, now);
    } catch (e) {
      if (!isUniqueViolation(e) || attempt >= 4) throw e;
    }
  }
}

export type BillingStatus = {
  access: Access;
  plans: { code: string; name: string; priceVnd: number; days: number }[];
  bankConfigured: boolean;
  openOrder: OrderView | null;
  history: { date: string; plan: string; amountVnd: number; status: string }[];
};

/** Everything the Thuê bao page shows. */
export async function billingStatus(user: { id: string; email: string }, now = new Date()): Promise<BillingStatus> {
  const [access, plans, open, paid] = await Promise.all([
    libraryAccess(user, now),
    db.plan.findMany({ where: { enabled: true }, orderBy: { sort: "asc" }, select: { code: true, name: true, priceVnd: true, days: true } }),
    db.order.findFirst({ where: { userId: user.id, status: "pending", expiresAt: { gt: now } }, orderBy: { createdAt: "desc" }, include: { plan: { select: { name: true } } } }),
    db.order.findMany({ where: { userId: user.id, status: "paid" }, orderBy: { paidAt: "desc" }, take: 20, include: { plan: { select: { name: true } } } }),
  ]);
  return {
    access,
    plans,
    bankConfigured: bankConfigured(),
    openOrder: open ? orderView(open, now) : null,
    history: paid.map((o) => ({ date: (o.paidAt ?? o.createdAt).toISOString(), plan: o.plan.name, amountVnd: o.amountVnd, status: o.status })),
  };
}
