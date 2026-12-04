import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession, readSessionToken, sessionCookie } from "@/lib/auth/session";

const Credentials = z.object({
  email: z.string().trim().toLowerCase().email("Email không hợp lệ"),
  password: z.string().min(8, "Mật khẩu cần ít nhất 8 ký tự").max(200),
});

const json = (body: unknown, status = 200, cookie?: string) =>
  Response.json(body, { status, headers: cookie ? { "set-cookie": cookie } : undefined });

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;

  if (action === "dang-xuat") {
    const token = readSessionToken(req);
    if (token) await destroySession(token);
    return json({ ok: true }, 200, sessionCookie(null));
  }

  const parsed = Credentials.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" }, 400);
  const { email, password } = parsed.data;

  if (action === "dang-ky") {
    if (await db.user.findUnique({ where: { email } })) return json({ error: "Email đã được đăng ký" }, 409);
    const user = await db.user.create({ data: { email, passwordHash: await hashPassword(password) } });
    return json({ ok: true }, 200, sessionCookie(await createSession(user.id)));
  }

  if (action === "dang-nhap") {
    const user = await db.user.findUnique({ where: { email } });
    if (!user || !(await verifyPassword(user.passwordHash, password)))
      return json({ error: "Email hoặc mật khẩu không đúng" }, 401);
    return json({ ok: true }, 200, sessionCookie(await createSession(user.id)));
  }

  return json({ error: "Không tìm thấy" }, 404);
}
