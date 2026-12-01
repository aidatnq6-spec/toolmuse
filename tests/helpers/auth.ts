import { db } from "@/lib/db";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";

export async function authedUser(email = "a@b.vn") {
  const user = await db.user.create({ data: { email, passwordHash: "x" } });
  return { user, cookie: `${SESSION_COOKIE}=${await createSession(user.id)}` };
}

export const ctx = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });
