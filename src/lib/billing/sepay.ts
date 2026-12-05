import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { recordPayment, type PaymentInput } from "@/lib/billing/payments";

/** SePay's dates ("YYYY-MM-DD HH:mm:ss") are Vietnam time with no zone. */
export const sepayTime = (s: string): Date => new Date(`${s.trim().replace(" ", "T")}+07:00`);

/** The signature SePay sends in X-SePay-Signature: HMAC-SHA256 of "<timestamp>.<raw body>". */
export const signSepay = (secret: string, timestamp: string, rawBody: string): string =>
  `sha256=${createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")}`;

/**
 * Checks a webhook against the shared secret, in constant time, on the exact bytes received. No age limit:
 * a genuine request replayed changes nothing, because payments are recorded once by transaction id.
 */
export function verifySepay(rawBody: string, headers: Headers, secret: string): boolean {
  const sig = headers.get("x-sepay-signature");
  const ts = headers.get("x-sepay-timestamp");
  if (!sig || !ts) return false;
  const want = Buffer.from(signSepay(secret, ts, rawBody));
  const got = Buffer.from(sig);
  return got.length === want.length && timingSafeEqual(got, want);
}

const Webhook = z.object({
  id: z.number().int(),
  transferType: z.string(),
  transferAmount: z.number(),
  content: z.string().nullish(),
  code: z.string().nullish(),
  referenceCode: z.string().nullish(),
  transactionDate: z.string(),
});

/** A SePay webhook as a payment; null for money going out. Throws on a body that is not a transaction. */
export function fromSepayWebhook(json: unknown): PaymentInput | null {
  const t = Webhook.parse(json);
  if (t.transferType !== "in") return null;
  return {
    provider: "sepay",
    providerTxId: String(t.id),
    amountVnd: Math.round(t.transferAmount),
    content: t.content ?? "",
    code: t.code || null,
    bankRef: t.referenceCode || null,
    txAt: sepayTime(t.transactionDate),
    via: "webhook",
  };
}

/** One transaction from SePay's transactions/list (amounts are decimal strings). */
export type SepayTx = {
  id: string;
  amount_in: string;
  transaction_content: string;
  code: string | null;
  reference_number: string | null;
  transaction_date: string;
};
export type SepayClient = { listTransactions(sinceId: string | null): Promise<SepayTx[]> };

/** SePay's user API for one bank account (Authorization: Bearer <token>). Errors never carry SePay's body. */
export function sepayClient(token: string, account: string): SepayClient {
  return {
    async listTransactions(sinceId) {
      const q = new URLSearchParams({ account_number: account, limit: "5000", ...(sinceId ? { since_id: sinceId } : {}) });
      const res = await fetch(`https://my.sepay.vn/userapi/transactions/list?${q}`, { headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
      if (!res.ok) throw new Error(`SePay trả mã ${res.status}`);
      const data = (await res.json()) as { transactions?: SepayTx[] };
      return data.transactions ?? [];
    },
  };
}

const idNum = (id: string) => (/^\d+$/.test(id) ? BigInt(id) : BigInt(-1));

/**
 * Catches up on transactions the webhook missed: everything after the saved cursor goes through recordPayment
 * (a transaction the webhook already recorded comes back as a duplicate). since_id is inclusive, so the cursor's
 * own transaction is skipped here. The very first poll (no cursor) skips what came in before Muse's first order:
 * the bank account's older history is not Muse's business and would only fill the admin review queue.
 */
export async function pollSepay(client: SepayClient, now = new Date()): Promise<{ seen: number; matched: number }> {
  const cursor = await db.billingCursor.findUnique({ where: { provider: "sepay" } });
  const last = cursor ? idNum(cursor.lastTxId) : BigInt(-1);
  const txs = (await client.listTransactions(cursor?.lastTxId ?? null)).filter((t) => idNum(t.id) > last).sort((a, b) => (idNum(a.id) < idNum(b.id) ? -1 : 1));
  const firstOrder = cursor ? null : await db.order.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  const before = (t: SepayTx) => !cursor && (!firstOrder || sepayTime(t.transaction_date) < firstOrder.createdAt);
  let seen = 0;
  let matched = 0;
  for (const t of txs) {
    const amount = Math.round(Number(t.amount_in));
    if (amount > 0 && !before(t)) {
      seen++;
      const r = await recordPayment(
        { provider: "sepay", providerTxId: t.id, amountVnd: amount, content: t.transaction_content ?? "", code: t.code || null, bankRef: t.reference_number || null, txAt: sepayTime(t.transaction_date), via: "poll" },
        now,
      );
      if (r.outcome === "matched") matched++;
    }
    await db.billingCursor.upsert({ where: { provider: "sepay" }, create: { provider: "sepay", lastTxId: t.id }, update: { lastTxId: t.id } });
  }
  return { seen, matched };
}
