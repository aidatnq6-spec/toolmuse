import { cookies } from "next/headers";
import { notFound as pageNotFound } from "next/navigation";
import type { User } from "@/generated/prisma/client";
import { getSessionUser, SESSION_COOKIE, userFromRequest } from "@/lib/auth/session";
import { env } from "@/lib/env";

/** `ADMIN_EMAILS`: comma-separated, case-insensitive. */
export const parseAdminEmails = (raw: string) =>
  new Set(raw.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));

export function isAdmin(user: { email: string } | null | undefined, raw: string = env.ADMIN_EMAILS): boolean {
  return !!user && parseAdminEmails(raw).has(user.email.trim().toLowerCase());
}

/** Admin pages: 404 for everyone else, logged out included, so the page's existence doesn't leak. */
export async function requireAdmin(): Promise<User> {
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user || !isAdmin(user)) pageNotFound();
  return user;
}

/**
 * Admin API routes: 404 (never 401) for everyone but admins. A bare 404, the same response Next gives when a
 * route handler calls notFound(), not the app's JSON "Không tìm thấy" that only real routes return.
 */
export async function withAdmin(req: Request, fn: (user: User) => Promise<Response>): Promise<Response> {
  const user = await userFromRequest(req);
  return user && isAdmin(user) ? fn(user) : new Response(null, { status: 404 });
}
