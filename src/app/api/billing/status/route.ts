import { withUser } from "@/lib/http";
import { billingStatus } from "@/lib/billing/orders";

/** Subscription state, plans, the open order and payment history for the Thuê bao page. */
export const GET = (req: Request) => withUser(req, async (user) => Response.json(await billingStatus(user)));
