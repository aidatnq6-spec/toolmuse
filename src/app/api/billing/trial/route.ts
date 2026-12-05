import { jsonError, withUser } from "@/lib/http";
import { startTrial } from "@/lib/billing/entitlements";

/** Starts the one free 7-day trial. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const r = await startTrial(user.id);
    return r.ok ? Response.json({ until: r.until.toISOString() }) : jsonError(r.error, r.status);
  });
