import { grantDays } from "@/lib/billing/entitlements";

/** Gives a test user library access for `days` days. */
export const subscribe = (userId: string, days = 30, kind: "paid" | "gift" = "gift") => grantDays({ userId, kind, days });
