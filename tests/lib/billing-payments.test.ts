import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { createOrder } from "@/lib/billing/orders";
import { findOrderCode, recordPayment, type PaymentInput } from "@/lib/billing/payments";
import { libraryAccess } from "@/lib/billing/entitlements";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

beforeEach(resetDb);

let n = 0;
const pay = (over: Partial<PaymentInput>): PaymentInput => ({
  provider: "sepay",
  providerTxId: String(++n),
  amountVnd: 99000,
  content: "",
  code: null,
  bankRef: null,
  txAt: new Date("2027-01-01T03:00:00Z"),
  via: "webhook",
  ...over,
});

async function setup(plan = "1m") {
  const { user } = await authedUser();
  const order = await createOrder(user.id, plan);
  return { user, order };
}

describe("findOrderCode", () => {
  it("prefers the provider's code, else searches the content", () => {
    expect(findOrderCode("MUSE7K3QX9", "x")).toBe("MUSE7K3QX9");
    expect(findOrderCode(null, "NGUYEN VAN A muse7k3qx9 chuyen tien")).toBe("MUSE7K3QX9");
    expect(findOrderCode(null, "chuyen tien")).toBeNull();
  });
});

describe("recordPayment", () => {
  it("matches code and amount, marks the order paid and grants the plan's days", async () => {
    const { user, order } = await setup("3m");
    const r = await recordPayment(pay({ code: order.code, content: `${order.code} chuyen tien`, amountVnd: 279000 }));
    expect(r.outcome).toBe("matched");
    expect(r.payment).toMatchObject({ status: "matched", orderId: order.id });
    expect(await db.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "paid", paymentId: r.payment!.id });
    const e = await db.entitlement.findFirstOrThrow({ where: { userId: user.id } });
    expect(e).toMatchObject({ kind: "paid", orderId: order.id, paymentId: r.payment!.id });
    expect(e.endsAt.getTime() - e.startsAt.getTime()).toBe(90 * 86_400_000);
    expect((await libraryAccess(user)).kind).toBe("paid");
  });

  it("records a transaction once even when webhook and poll race", async () => {
    const { order } = await setup();
    const tx = pay({ code: order.code, providerTxId: "777" });
    const results = await Promise.all([recordPayment({ ...tx, via: "webhook" }), recordPayment({ ...tx, via: "poll" })]);
    expect(results.map((r) => r.outcome).sort()).toEqual(["duplicate", "matched"]);
    expect(await db.payment.count()).toBe(1);
    expect(await db.entitlement.count()).toBe(1);
  });

  it("treats the same bank reference, amount and time as a duplicate even with another id", async () => {
    const { order } = await setup();
    await recordPayment(pay({ code: order.code, bankRef: "FT27001", providerTxId: "1001" }));
    const again = await recordPayment(pay({ code: order.code, bankRef: "FT27001", providerTxId: "abc-1001", via: "poll" }));
    expect(again.outcome).toBe("duplicate");
    expect(await db.payment.count()).toBe(1);
    expect(await db.entitlement.count()).toBe(1);
  });

  it("finds the code in mangled transfer content", async () => {
    const { user } = await authedUser("m@muse.vn");
    const plan = await db.plan.findUniqueOrThrow({ where: { code: "1m" } });
    await db.order.create({ data: { userId: user.id, planId: plan.id, code: "MUSE7K3QX9", amountVnd: 99000, days: 30, expiresAt: new Date(Date.now() + 3600_000) } });
    const r = await recordPayment(pay({ code: null, content: "muse 7k3-qx9 chuyen tien" }));
    expect(r.outcome).toBe("matched");
  });

  it("accepts the right amount for an expired or cancelled order", async () => {
    for (const status of ["pending", "cancelled"]) {
      const { order } = await setup();
      await db.order.update({ where: { id: order.id }, data: { status, expiresAt: new Date(Date.now() - 86_400_000) } });
      expect((await recordPayment(pay({ code: order.code }))).outcome).toBe("matched");
      await resetDb();
    }
  });

  it("sends short, over, unknown and already-paid payments to review with a reason", async () => {
    const { order } = await setup();
    const cases: [Partial<PaymentInput>, string][] = [
      [{ code: order.code, amountVnd: 50000 }, "Chuyển thiếu"],
      [{ code: order.code, amountVnd: 100000 }, "Chuyển dư"],
      [{ code: "MUSEZZZZZZ" }, "Không tìm thấy mã đơn"],
      [{ content: "chuyen tien khong ghi ma" }, "Không tìm thấy mã đơn"],
    ];
    for (const [over, reason] of cases) {
      const r = await recordPayment(pay(over));
      expect(r.outcome).toBe("review");
      expect(r.payment).toMatchObject({ status: "review", reason });
      // A payment whose order was found keeps it, so the admin sees whose order it is.
      expect(r.payment!.orderId).toBe(over.code === order.code ? order.id : null);
    }
    expect(await db.entitlement.count()).toBe(0);
    await recordPayment(pay({ code: order.code }));
    const twice = await recordPayment(pay({ code: order.code }));
    expect(twice.payment).toMatchObject({ status: "review", reason: "Đơn đã thanh toán, có thể chuyển hai lần" });
    expect(await db.entitlement.count()).toBe(1);
  });

  it("ignores money going out", async () => {
    expect((await recordPayment(pay({ amountVnd: 0 }))).outcome).toBe("ignored");
    expect(await db.payment.count()).toBe(0);
  });
});
