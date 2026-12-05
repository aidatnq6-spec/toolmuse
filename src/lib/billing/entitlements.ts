import type { Entitlement, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/admin/access";
import { DAY_MS, TRIAL_DAYS } from "@/lib/billing/plans";

export type AccessKind = "admin" | "trial" | "paid" | "gift" | "expired" | "none";
export type Access = { allowed: boolean; kind: AccessKind; until: Date | null; canUploadPrivate: boolean; trialUsed: boolean };
export type GrantKind = "trial" | "paid" | "gift";

/**
 * What a user may do with the template library and the MCP gateway right now.
 * A paid or gift period that has not ended counts at once, even when it starts after a running trial.
 */
export async function libraryAccess(user: { id: string; email: string }, now = new Date()): Promise<Access> {
  const periods = await db.entitlement.findMany({ where: { userId: user.id }, select: { kind: true, endsAt: true } });
  const trialUsed = periods.some((p) => p.kind === "trial");
  if (isAdmin(user)) return { allowed: true, kind: "admin", until: null, canUploadPrivate: true, trialUsed };
  if (!periods.length) return { allowed: false, kind: "none", until: null, canUploadPrivate: false, trialUsed };
  const until = new Date(Math.max(...periods.map((p) => p.endsAt.getTime())));
  const allowed = until > now;
  const bought = periods.filter((p) => p.kind !== "trial" && p.endsAt > now).sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())[0];
  const kind: AccessKind = bought ? (bought.kind as "paid" | "gift") : allowed ? "trial" : "expired";
  return { allowed, kind, until, canUploadPrivate: kind === "paid" || kind === "gift", trialUsed };
}

export type GrantArgs = {
  userId: string;
  kind: GrantKind;
  days: number;
  orderId?: string;
  paymentId?: string;
  grantedBy?: string;
  tx?: Prisma.TransactionClient;
};

/** Adds `days` after the user's current end (or from now), locking the user so concurrent grants stack. */
export async function grantDays(args: GrantArgs, now = new Date()): Promise<Entitlement> {
  const run = async (tx: Prisma.TransactionClient) => {
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${args.userId} FOR UPDATE`;
    const last = await tx.entitlement.aggregate({ where: { userId: args.userId }, _max: { endsAt: true } });
    const end = last._max.endsAt;
    const startsAt = end && end > now ? end : now;
    return tx.entitlement.create({
      data: {
        userId: args.userId,
        kind: args.kind,
        startsAt,
        endsAt: new Date(startsAt.getTime() + args.days * DAY_MS),
        orderId: args.orderId,
        paymentId: args.paymentId,
        grantedBy: args.grantedBy,
      },
    });
  };
  return args.tx ? run(args.tx) : db.$transaction(run);
}

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "P2002";

/** Starts the one free 7-day trial a user gets. */
export async function startTrial(userId: string, now = new Date()): Promise<{ ok: true; until: Date } | { ok: false; error: string; status: 409 }> {
  const periods = await db.entitlement.findMany({ where: { userId }, select: { kind: true, endsAt: true } });
  if (periods.some((p) => p.kind === "trial")) return { ok: false, status: 409, error: "Bạn đã dùng thử rồi" };
  if (periods.some((p) => p.endsAt > now)) return { ok: false, status: 409, error: "Bạn đang có thuê bao còn hạn" };
  try {
    const e = await grantDays({ userId, kind: "trial", days: TRIAL_DAYS }, now);
    return { ok: true, until: e.endsAt };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, status: 409, error: "Bạn đã dùng thử rồi" };
    throw e;
  }
}
