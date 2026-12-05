import { db } from "@/lib/db";
import { jsonError, withUser } from "@/lib/http";
import { libraryAccess } from "@/lib/billing/entitlements";
import { NEED_SUB } from "@/lib/library/access";
import { mcpAddCommand, mcpUrl, newMcpToken } from "@/lib/mcp/auth";

/** Whether the user may connect Claude, has a code, and when it was last used. Never the code itself. */
export const GET = (req: Request) =>
  withUser(req, async (user) => {
    const key = await db.mcpKey.findUnique({ where: { userId: user.id } });
    return Response.json({ allowed: (await libraryAccess(user)).allowed, hasKey: !!key, lastUsedAt: key?.lastUsedAt?.toISOString() ?? null, mcpUrl: mcpUrl(req) });
  });

/** A new code (the old one stops working) and the command to paste into Claude Code. The only time the code is shown. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    if (!(await libraryAccess(user)).allowed) return jsonError(NEED_SUB, 403);
    const { token, hash } = newMcpToken();
    await db.mcpKey.upsert({ where: { userId: user.id }, create: { userId: user.id, tokenHash: hash }, update: { tokenHash: hash, lastUsedAt: null } });
    return Response.json({ token, command: mcpAddCommand(mcpUrl(req), token) });
  });
