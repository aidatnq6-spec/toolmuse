import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { PaymentInput } from "@/lib/billing/payments";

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
