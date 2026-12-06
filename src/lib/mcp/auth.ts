import { createHash, randomBytes } from "node:crypto";
import type { User } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

/** A fresh Claude connection code. Only its hash is stored; the code is shown once. */
export function newMcpToken(): { token: string; hash: string } {
  const token = `mc_${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashMcpToken(token) };
}

const hashMcpToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * The user behind `Authorization: Bearer mc_…`, or null for a missing or wrong code. Records when the code was
 * last used. Subscription is checked by each tool, so an expired user can still finish a running build.
 */
export async function userFromMcpToken(authorization: string | null): Promise<User | null> {
  const token = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];
  if (!token) return null;
  const key = await db.mcpKey.findUnique({ where: { tokenHash: hashMcpToken(token) }, include: { user: true } });
  if (!key) return null;
  await db.mcpKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
  return key.user;
}

/** Where Claude reaches the gateway: MUSE_PUBLIC_URL, else the address this request came in on. */
export const mcpUrl = (req: Request) => `${(env.MUSE_PUBLIC_URL ?? new URL(req.url).origin).replace(/\/$/, "")}/api/mcp`;

/** `--scope user`: without it Claude Code only sees Muse when started in the folder the command ran in. */
export const mcpAddCommand = (url: string, token: string) =>
  `claude mcp add --scope user --transport http muse ${url} --header "Authorization: Bearer ${token}"`;
