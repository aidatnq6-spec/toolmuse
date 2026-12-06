import { jsonError, withUser } from "@/lib/http";
import { checkAndSave } from "@/lib/publish/settings";

/** "Kiểm tra kết nối": re-reads which channels the stored profile has connected. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    try {
      return Response.json(await checkAndSave(user.id, {}));
    } catch (err) {
      const msg = (err as { userMessage?: string }).userMessage;
      if (msg) return jsonError(msg, 400);
      throw err;
    }
  });
