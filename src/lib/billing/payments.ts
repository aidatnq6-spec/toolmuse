import type { Payment, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { grantDays } from "@/lib/billing/entitlements";

/** A bank transaction in the shape every source (webhook, poll, admin) turns its own into. */
export type PaymentInput = {
  provider: "sepay";
  providerTxId: string;
  amountVnd: number;
  content: string;
  code: string | null;
  bankRef: string | null;
  txAt: Date;
  via: "webhook" | "poll" | "manual";
};

export type RecordOutcome = "matched" | "review" | "duplicate" | "ignored";

/**
 * The order code in a transfer: the provider's own extraction when it looks right, else a search of the content
 * after dropping what banks insert (spaces, dashes, dots) and upper-casing.
 */
export function findOrderCode(code: string | null, content: string): string | null {
  if (code && /^MUSE[A-Z2-9]{6}$/i.test(code)) return code.toUpperCase();
  return /MUSE[A-Z2-9]{6}/.exec(content.replace(/[^A-Za-z0-9]/g, "").toUpperCase())?.[0] ?? null;
}

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "P2002";

/** Ties a payment to its order and grants the order's days, or sends it to review with the reason. */
async function settle(tx: Prisma.TransactionClient, payment: Payment, now: Date): Promise<Payment> {
  // A review payment keeps the order it names, so the admin sees whose it is and can settle it against that order.
  const review = (reason: string, orderId: string | null = null) => tx.payment.update({ where: { id: payment.id }, data: { status: "review", reason, orderId } });
  const code = findOrderCode(payment.code, payment.content);
  const order = code ? await tx.order.findUnique({ where: { code } }) : null;
  if (!order) return review("Không tìm thấy mã đơn");
  if (order.status === "paid") return review("Đơn đã thanh toán, có thể chuyển hai lần", order.id);
  if (payment.amountVnd < order.amountVnd) return review("Chuyển thiếu", order.id);
  if (payment.amountVnd > order.amountVnd) return review("Chuyển dư", order.id);
  // An order past its 24 hours, or cancelled for a newer one, still takes the right amount: the customer paid.
  const { count } = await tx.order.updateMany({ where: { id: order.id, status: { not: "paid" } }, data: { status: "paid", paidAt: now, paymentId: payment.id } });
  if (!count) return review("Đơn đã thanh toán, có thể chuyển hai lần", order.id);
  await grantDays({ userId: order.userId, kind: "paid", days: order.days, orderId: order.id, paymentId: payment.id, tx }, now);
  return tx.payment.update({ where: { id: payment.id }, data: { status: "matched", orderId: order.id, reason: null } });
}

/**
 * Records one incoming transaction exactly once, whichever source sees it first, and renews the matching order.
 * The unique (provider, providerTxId) is what keeps a webhook retry or a poll from renewing twice.
 */
export async function recordPayment(input: PaymentInput, now = new Date()): Promise<{ payment: Payment | null; outcome: RecordOutcome }> {
  if (input.amountVnd <= 0) return { payment: null, outcome: "ignored" };
  if (input.bankRef) {
    const same = await db.payment.findFirst({ where: { bankRef: input.bankRef, amountVnd: input.amountVnd, txAt: input.txAt } });
    if (same) return { payment: same, outcome: "duplicate" };
  }
  try {
    const payment = await db.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          provider: input.provider,
          providerTxId: input.providerTxId,
          amountVnd: input.amountVnd,
          content: input.content,
          code: input.code,
          bankRef: input.bankRef || null,
          txAt: input.txAt,
          via: input.via,
          status: "review",
        },
      });
      return settle(tx, created, now);
    });
    return { payment, outcome: payment.status === "matched" ? "matched" : "review" };
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const existing = await db.payment.findUnique({ where: { provider_providerTxId: { provider: input.provider, providerTxId: input.providerTxId } } });
    if (!existing) throw e;
    return { payment: existing, outcome: "duplicate" };
  }
}
