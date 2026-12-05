import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { grantDays } from "@/lib/billing/entitlements";
import { UserError } from "@/lib/google/errors";

const NO_USER = "Email này chưa đăng ký";
const BAD = "Dữ liệu không hợp lệ";

export type ResolveAction =
  | { kind: "assign"; email: string; orderId?: string; planCode?: string; days?: number }
  | { kind: "refunded"; note?: string }
  | { kind: "ignored"; note?: string };

const paymentSelect = {
  id: true,
  amountVnd: true,
  content: true,
  code: true,
  txAt: true,
  via: true,
  status: true,
  reason: true,
  note: true,
  orderId: true,
  order: { select: { code: true, status: true, user: { select: { email: true } } } },
} satisfies Prisma.PaymentSelect;

/** Everything the admin billing page shows. */
export async function adminOverview() {
  const [plans, review, orders, payments] = await Promise.all([
    db.plan.findMany({ orderBy: { sort: "asc" } }),
    db.payment.findMany({ where: { status: "review" }, orderBy: { txAt: "asc" }, select: paymentSelect }),
    db.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, code: true, amountVnd: true, days: true, status: true, createdAt: true, expiresAt: true, paidAt: true, plan: { select: { name: true } }, user: { select: { email: true } } },
    }),
    db.payment.findMany({ orderBy: { txAt: "desc" }, take: 50, select: paymentSelect }),
  ]);
  return { plans, review, orders, payments };
}

export type AdminOverview = Awaited<ReturnType<typeof adminOverview>>;

export const reviewCount = () => db.payment.count({ where: { status: "review" } });

/** Changes a plan's price, length or availability; two enabled plans may not share a price (the amount picks the order). */
export async function updatePlan(code: string, patch: { priceVnd?: number; days?: number; enabled?: boolean }) {
  const plan = await db.plan.findUnique({ where: { code } });
  if (!plan) throw new UserError("Gói không hợp lệ");
  const ok = (n: number | undefined, min: number) => n === undefined || (Number.isInteger(n) && n >= min);
  if (!ok(patch.priceVnd, 1) || !ok(patch.days, 1)) throw new UserError(BAD);
  const next = { priceVnd: patch.priceVnd ?? plan.priceVnd, days: patch.days ?? plan.days, enabled: patch.enabled ?? plan.enabled };
  if (next.enabled) {
    const clash = await db.plan.findFirst({ where: { enabled: true, priceVnd: next.priceVnd, NOT: { id: plan.id } } });
    if (clash) throw new UserError("Hai gói đang bật không được trùng giá");
  }
  return db.plan.update({ where: { id: plan.id }, data: next });
}

const userByEmail = async (tx: Prisma.TransactionClient, email: string) => {
  const user = await tx.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user) throw new UserError(NO_USER);
  return user;
};

/**
 * Settles a payment that needed a human: gives its days to a customer (to their order, or by plan or day count),
 * or closes it as refunded or ignored. Only a payment still in review can be settled, and only once.
 */
export async function resolvePayment(paymentId: string, adminEmail: string, action: ResolveAction, now = new Date()) {
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
    if (!locked.length) throw new UserError("Không tìm thấy giao dịch");
    if (locked[0].status !== "review") throw new UserError("Giao dịch đã xử lý");

    if (action.kind !== "assign")
      return tx.payment.update({ where: { id: paymentId }, data: { status: action.kind, note: action.note?.trim() || null } });

    const user = await userByEmail(tx, action.email);
    if (action.orderId) {
      const order = await tx.order.findUnique({ where: { id: action.orderId } });
      if (!order || order.userId !== user.id) throw new UserError("Đơn không thuộc email này");
      const { count } = await tx.order.updateMany({ where: { id: order.id, status: { not: "paid" } }, data: { status: "paid", paidAt: now, paymentId } });
      if (!count) throw new UserError("Đơn đã thanh toán");
      await grantDays({ userId: user.id, kind: "paid", days: order.days, orderId: order.id, paymentId, grantedBy: adminEmail, tx }, now);
      return tx.payment.update({ where: { id: paymentId }, data: { status: "matched", orderId: order.id } });
    }

    let days = action.days;
    if (action.planCode) {
      const plan = await tx.plan.findUnique({ where: { code: action.planCode } });
      if (!plan) throw new UserError("Gói không hợp lệ");
      days = plan.days;
    }
    if (!days || !Number.isInteger(days) || days < 1 || days > 3650) throw new UserError(BAD);
    await grantDays({ userId: user.id, kind: "paid", days, paymentId, grantedBy: adminEmail, tx }, now);
    return tx.payment.update({ where: { id: paymentId }, data: { status: "matched" } });
  });
}

/** Free days from the owner (a partner, a refund in kind, a former LIBRARY_EMAILS member). */
export async function giftDays(email: string, days: number, adminEmail: string, now = new Date()) {
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw new UserError(BAD);
  return db.$transaction(async (tx) => {
    const user = await userByEmail(tx, email);
    return grantDays({ userId: user.id, kind: "gift", days, grantedBy: adminEmail, tx }, now);
  });
}
