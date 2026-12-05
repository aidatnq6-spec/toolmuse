import { z } from "zod";
import { jsonError } from "@/lib/http";
import { confirmUpload, isScope, libraryUser } from "@/lib/library/templates";

const Body = z.object({ scope: z.string(), key: z.string().min(1).max(300) });

/** Step 2 of an upload: check the zip that arrived and file it as the template's new current version. */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !isScope(body.data.scope)) return jsonError("Dữ liệu không hợp lệ", 400);
  const user = await libraryUser(req, body.data.scope);
  if (user instanceof Response) return user;
  const r = await confirmUpload(user, body.data.scope, body.data.key);
  if (!r.ok) return jsonError(r.error, r.status);
  return Response.json({ templateId: r.templateId, versionId: r.versionId, version: r.version, ...(r.warning ? { warning: r.warning } : {}) });
}
