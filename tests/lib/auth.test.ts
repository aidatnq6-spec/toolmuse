import { describe, it, expect, beforeEach } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, getSessionUser, destroySession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";

describe("password", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("matkhau123");
    expect(await verifyPassword(hash, "matkhau123")).toBe(true);
    expect(await verifyPassword(hash, "sai")).toBe(false);
  });
});

describe("session", () => {
  beforeEach(resetDb);

  it("returns the user for a fresh token and stores only its hash", async () => {
    const user = await db.user.create({ data: { email: "a@b.vn", passwordHash: "x" } });
    const token = await createSession(user.id);
    expect((await getSessionUser(token))?.id).toBe(user.id);
    expect(await db.session.count({ where: { tokenHash: token } })).toBe(0);
  });

  it("returns null for an expired session", async () => {
    const user = await db.user.create({ data: { email: "a@b.vn", passwordHash: "x" } });
    const token = await createSession(user.id);
    await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await getSessionUser(token)).toBeNull();
  });

  it("returns null after destroy and for undefined", async () => {
    const user = await db.user.create({ data: { email: "a@b.vn", passwordHash: "x" } });
    const token = await createSession(user.id);
    await destroySession(token);
    expect(await getSessionUser(token)).toBeNull();
    expect(await getSessionUser(undefined)).toBeNull();
  });
});
