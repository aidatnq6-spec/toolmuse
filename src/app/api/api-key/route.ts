import { z } from "zod";
import { userFromRequest } from "@/lib/auth/session";
import { getUserKeyLast4, saveUserKey, validateGoogleKey } from "@/lib/apikey";

const unauthorized = () => Response.json({ error: "Vui lòng đăng nhập" }, { status: 401 });
const Body = z.object({ apiKey: z.string().trim().min(20).max(200) });

const REASON_MSG = {
  invalid: "API key không hợp lệ",
  quota: "Key hợp lệ nhưng đã hết hạn mức Google, thử lại sau",
  network: "Không kết nối được Google, vui lòng thử lại",
} as const;

export async function GET(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  return Response.json({ last4: await getUserKeyLast4(user.id) });
}

export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: REASON_MSG.invalid }, { status: 400 });
  const check = await validateGoogleKey(parsed.data.apiKey);
  if (!check.ok) return Response.json({ error: REASON_MSG[check.reason] }, { status: 400 });
  await saveUserKey(user.id, parsed.data.apiKey);
  return Response.json({ last4: parsed.data.apiKey.slice(-4) });
}
