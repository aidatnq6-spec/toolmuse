import { buildOfficeSnapshot } from "@/lib/admin/office";
import { withAdmin } from "@/lib/admin/access";

export const dynamic = "force-dynamic";

/** Live snapshot for the admin 3D office (404 for everyone but admins). */
export const GET = (req: Request) =>
  withAdmin(req, async (user) => Response.json(await buildOfficeSnapshot(user.id), { headers: { "Cache-Control": "no-store" } }));
