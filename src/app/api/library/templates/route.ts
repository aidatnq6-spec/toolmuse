import { jsonError } from "@/lib/http";
import { isScope, libraryUser, listScope } from "@/lib/library/templates";

/** Templates of one scope with their versions: shared (admins) or mine. */
export async function GET(req: Request) {
  const scope = new URL(req.url).searchParams.get("scope");
  if (!isScope(scope)) return jsonError("Dữ liệu không hợp lệ", 400);
  const user = await libraryUser(req, scope);
  if (user instanceof Response) return user;
  return Response.json({ templates: await listScope(user, scope) });
}
