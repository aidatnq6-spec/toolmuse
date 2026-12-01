import { createHash, randomBytes } from "node:crypto";
import type { User } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export const SESSION_COOKIE = "muse_session";
const MAX_AGE_SEC = 30 * 24 * 60 * 60;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.session.create({
    data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + MAX_AGE_SEC * 1000) },
  });
  return token;
}

export async function getSessionUser(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!session || session.expiresAt <= new Date()) return null;
  return session.user;
}

export async function destroySession(token: string): Promise<void> {
  await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
}

export function readSessionToken(req: Request): string | undefined {
  const cookie = req.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return v.join("=");
  }
  return undefined;
}

export const userFromRequest = (req: Request) => getSessionUser(readSessionToken(req));

export function sessionCookie(token: string | null): string {
  const base = `${SESSION_COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return token ? `${base}; Max-Age=${MAX_AGE_SEC}${secure}` : `${base}; Max-Age=0${secure}`;
}
