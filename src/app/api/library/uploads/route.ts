import { z } from "zod";
import { jsonError } from "@/lib/http";
import { incomingKey, isScope, libraryUser } from "@/lib/library/templates";
import { signedPutUrl } from "@/lib/storage";
import { ZIP_MAX_BYTES } from "@/lib/library/zip";

const Body = z.object({ scope: z.string(), size: z.number().int().positive() });

/** Step 1 of an upload: a signed URL the browser PUTs the zip to. */
export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !isScope(body.data.scope)) return jsonError("Dữ liệu không hợp lệ", 400);
  const user = await libraryUser(req, body.data.scope, "upload");
  if (user instanceof Response) return user;
  if (body.data.size > ZIP_MAX_BYTES) return jsonError("Zip quá 200 MB", 400);
  const key = incomingKey(user.id);
  return Response.json({ key, uploadUrl: await signedPutUrl(key, "application/zip", 3600, body.data.size) });
}
