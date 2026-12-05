import { db } from "@/lib/db";
import { env } from "@/lib/env";

export type PlanCode = "1m" | "3m" | "12m";

/** The plans the owner priced; the migration inserts the same rows. */
export const DEFAULT_PLANS: { code: PlanCode; name: string; priceVnd: number; days: number; sort: number }[] = [
  { code: "1m", name: "1 tháng", priceVnd: 99_000, days: 30, sort: 1 },
  { code: "3m", name: "3 tháng", priceVnd: 279_000, days: 90, sort: 2 },
  { code: "12m", name: "12 tháng", priceVnd: 990_000, days: 365, sort: 3 },
];

export { TRIAL_DAYS } from "@/lib/billing/trial";
export const ORDER_TTL_MS = 24 * 3600_000;
export const MAX_PENDING_ORDERS = 3;
export const DAY_MS = 86_400_000;

/** Puts the default plans back (tests; a fresh database gets them from the migration). */
export async function seedDefaultPlans(): Promise<void> {
  for (const p of DEFAULT_PLANS)
    await db.plan.upsert({ where: { code: p.code }, create: { id: `plan_${p.code}`, ...p }, update: { ...p, enabled: true } });
}

/** Bank details for the QR are all set: otherwise Muse shows "Chưa cấu hình thanh toán" instead of selling. */
export const bankConfigured = () => !!(env.BANK_CODE && env.BANK_ACCOUNT && env.BANK_HOLDER);
