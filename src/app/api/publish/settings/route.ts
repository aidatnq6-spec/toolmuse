import { z } from "zod";
import { jsonError, withUser } from "@/lib/http";
import { checkAndSave, publishSettingsView } from "@/lib/publish/settings";

const Body = z.object({
  apiKey: z.string().trim().min(10).max(300).optional(),
  profile: z.string().trim().min(1).max(64).regex(/^[\w@-]+$/),
  facebookPageId: z.string().trim().max(64).regex(/^\d*$/).nullable().optional(),
});

/** Cài đặt › Đăng tự động: Upload-Post key (last 4 only), profile and connected channels. */
export const GET = (req: Request) => withUser(req, async (user) => Response.json(await publishSettingsView(user.id)));

/** Saves after Upload-Post confirms the key and profile; a blank key keeps the stored one. */
export const PUT = (req: Request) =>
  withUser(req, async (user) => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Tên hồ sơ chỉ gồm chữ, số, _, @, - và mã Page chỉ gồm số", 400);
    try {
      return Response.json(await checkAndSave(user.id, body.data));
    } catch (err) {
      const msg = (err as { userMessage?: string }).userMessage;
      if (msg) return jsonError(msg, 400);
      throw err;
    }
  });
