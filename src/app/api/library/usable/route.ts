import { jsonError, withUser } from "@/lib/http";
import { canUseLibrary, SOON } from "@/lib/library/access";
import { listUsableTemplates } from "@/lib/library/templates";

/** Templates this user can build in Claude Code: enabled shared ones and their own. */
export async function GET(req: Request) {
  return withUser(req, async (user) => {
    if (!canUseLibrary(user)) return jsonError(SOON, 403);
    return Response.json({ templates: await listUsableTemplates(user.id) });
  });
}
