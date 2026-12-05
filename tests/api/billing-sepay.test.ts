import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST as webhook } from "@/app/api/billing/sepay/route";
import { db } from "@/lib/db";
import { createOrder } from "@/lib/billing/orders";
import { libraryAccess } from "@/lib/billing/entitlements";
import { sepayTime, signSepay } from "@/lib/billing/sepay";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

beforeEach(resetDb);

const SECRET = "test-sepay-secret";
let n = 9000;
const body = (code: string, over: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: ++n,
    gateway: "MBBank",
    transactionDate: "2027-01-01 10:00:00",
    accountNumber: "0123456789",
    subAccount: "",
    code,
    content: `${code} chuyen tien`,
    transferType: "in",
    description: "",
    transferAmount: 99000,
    accumulated: 0,
    referenceCode: `FT${n}`,
    ...over,
  });
const send = (raw: string, sign: string | null = signSepay(SECRET, "1767225600", raw), ts = "1767225600") =>
  webhook(
    new Request("http://localhost/api/billing/sepay", {
      method: "POST",
      headers: { "content-type": "application/json", ...(sign ? { "x-sepay-signature": sign, "x-sepay-timestamp": ts } : {}) },
      body: raw,
    }),
  );

describe("SePay webhook", () => {
  it("a signed payment renews the subscription", async () => {
    const { user } = await authedUser();
    const order = await createOrder(user.id, "1m");
    const res = await send(body(order.code));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect((await libraryAccess(user)).kind).toBe("paid");
    expect(await db.payment.findFirstOrThrow()).toMatchObject({ via: "webhook", status: "matched", bankRef: `FT${n}` });
  });

  it("refuses a missing or wrong signature, and a body changed after signing", async () => {
    const raw = body("MUSEAAAAAA");
    expect((await send(raw, null)).status).toBe(401);
    expect((await send(raw, "sha256=" + "0".repeat(64))).status).toBe(401);
    const signed = signSepay(SECRET, "1767225600", raw);
    expect((await send(raw.replace("99000", "990000"), signed)).status).toBe(401);
    expect(await db.payment.count()).toBe(0);
  });

  it("a resent webhook is a no-op that still answers success", async () => {
    const { user } = await authedUser();
    const order = await createOrder(user.id, "1m");
    const raw = body(order.code);
    expect((await send(raw)).status).toBe(200);
    const again = await send(raw);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ success: true });
    expect(await db.entitlement.count()).toBe(1);
  });

  it("money going out is acknowledged and ignored", async () => {
    const res = await send(body("MUSEAAAAAA", { transferType: "out" }));
    expect(res.status).toBe(200);
    expect(await db.payment.count()).toBe(0);
  });

  it("refuses a body that is not a SePay transaction", async () => {
    expect((await send(JSON.stringify({ hello: 1 }))).status).toBe(400);
  });

  it("logs each rejection without the signature, secret or body", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const raw = body("MUSEAAAAAA");
      const bad = "sha256=" + "ab".repeat(32);
      await send(raw, bad);
      await send(JSON.stringify({ hello: 1 }));
      const lines = warn.mock.calls.map((c) => c.join(" "));
      expect(lines).toEqual(["[billing] webhook rejected: bad signature", "[billing] webhook rejected: unreadable body"]);
      for (const l of lines) for (const secretish of [SECRET, bad, "MUSEAAAAAA", "hello"]) expect(l).not.toContain(secretish);
    } finally {
      warn.mockRestore();
    }
  });

  it("reads SePay's Vietnam-time dates", () => {
    expect(sepayTime("2027-01-01 07:00:00").toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});
