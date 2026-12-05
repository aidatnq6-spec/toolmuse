import { withAdmin } from "@/lib/admin/access";
import { adminOverview } from "@/lib/billing/admin";

export const dynamic = "force-dynamic";

/** Plans, payments waiting for a human and recent activity (404 for everyone but admins). */
export const GET = (req: Request) =>
  withAdmin(req, async () => Response.json(await adminOverview(), { headers: { "Cache-Control": "no-store" } }));
