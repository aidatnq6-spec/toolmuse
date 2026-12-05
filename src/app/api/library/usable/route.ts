import { jsonError, withUser } from "@/lib/http";
import { libraryAccess } from "@/lib/billing/entitlements";
import { NEED_SUB } from "@/lib/library/access";
import { listUsableTemplates } from "@/lib/library/templates";

/** Templates this user can build in Claude Code: enabled shared ones and their own. After expiry: the list, flagged. */
export async function GET(req: Request) {
  return withUser(req, async (user) => {
    const access = await libraryAccess(user);
    if (!access.allowed && access.kind !== "expired") return jsonError(NEED_SUB, 403);
    return Response.json({ templates: await listUsableTemplates(user.id), expired: !access.allowed });
  });
}
