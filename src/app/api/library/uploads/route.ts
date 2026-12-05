import { z } from "zod";
import { jsonError } from "@/lib/http";
import { incomingKey, isScope, libraryUser } from "@/lib/library/templates";
import { signedPutUrl } from "@/lib/storage";

const Body = z.object({ scope: z.string() });

/** Step 1 of an upload: a signed URL the browser PUTs the zip to. */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !isScope(body.data.scope)) return jsonError("Dữ liệu không hợp lệ", 400);
  const user = await libraryUser(req, body.data.scope);
  if (user instanceof Response) return user;
  const key = incomingKey(user.id);
  return Response.json({ key, uploadUrl: await signedPutUrl(key, "application/zip") });
}
