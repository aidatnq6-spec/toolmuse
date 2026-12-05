import { createHash, randomBytes } from "node:crypto";
import type { Runner } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";

/** A fresh connection code for a build machine. Only its hash is stored; the code is shown once. */
export function newRunnerToken(): { token: string; hash: string } {
  const token = `mr_${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashRunnerToken(token) };
}

export const hashRunnerToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Runs `fn` with the runner whose code is in `Authorization: Bearer …`, or answers 401. */
export async function withRunner(req: Request, fn: (runner: Runner) => Promise<Response>): Promise<Response> {
  const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  const runner = token ? await db.runner.findUnique({ where: { tokenHash: hashRunnerToken(token) } }) : null;
  return runner ? fn(runner) : jsonError("Mã máy dựng không hợp lệ", 401);
}
