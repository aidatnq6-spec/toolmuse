import { authedUser } from "./auth";
import { grantDays } from "@/lib/billing/entitlements";

/** Gives a test user library access for `days` days. */
export const subscribe = (userId: string, days = 30, kind: "paid" | "gift" = "gift") => grantDays({ userId, kind, days });

/** A registered user with a running paid subscription (what LIBRARY_EMAILS used to give). */
export async function member(email: string, days = 30) {
  const u = await authedUser(email);
  await subscribe(u.user.id, days, "paid");
  return u;
}
