import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { createOrder } from "@/lib/billing/orders";
import { recordPayment } from "@/lib/billing/payments";
import { pollSepay, sepayTime, type SepayClient, type SepayTx } from "@/lib/billing/sepay";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

beforeEach(resetDb);

const tx = (id: string, code: string, amount = "99000.00"): SepayTx => ({
  id,
  amount_in: amount,
  transaction_content: `${code} chuyen tien`,
  code,
  reference_number: `FT${id}`,
  transaction_date: "2027-01-01 10:00:00",
});
/** A fake SePay that answers each call with the next list, and remembers the since_id it was asked for. */
function fake(...pages: SepayTx[][]) {
  const asked: (string | null)[] = [];
  const client: SepayClient = { listTransactions: async (sinceId) => (asked.push(sinceId), pages.shift() ?? []) };
  return { client, asked };
}

describe("pollSepay", () => {
  it("credits a payment the webhook missed and moves the cursor", async () => {
    const { user } = await authedUser();
    const order = await createOrder(user.id, "1m");
    const { client, asked } = fake([tx("41", order.code), tx("40", "x", "0.00")]);
    expect(await pollSepay(client)).toEqual({ seen: 1, matched: 1 });
    expect(asked).toEqual([null]);
    expect(await db.billingCursor.findUniqueOrThrow({ where: { provider: "sepay" } })).toMatchObject({ lastTxId: "41" });
    expect(await db.payment.findFirstOrThrow()).toMatchObject({ via: "poll", status: "matched" });
  });

  it("skips what it has already seen (since_id is inclusive)", async () => {
    const { user } = await authedUser();
    const a = await createOrder(user.id, "1m");
    const b = await createOrder(user.id, "1m");
    const { client, asked } = fake([tx("50", a.code)], [tx("50", a.code), tx("51", b.code)]);
    await pollSepay(client);
    expect(await pollSepay(client)).toEqual({ seen: 1, matched: 1 });
    expect(asked).toEqual([null, "50"]);
    expect(await db.payment.count()).toBe(2);
    expect(await db.entitlement.count()).toBe(2);
  });

  it("first poll does not import bank history from before Muse took orders", async () => {
    const { user } = await authedUser();
    const order = await createOrder(user.id, "1m", new Date("2026-12-20T00:00:00Z"));
    const old = { ...tx("70", "tien hang thang 11"), code: "", transaction_date: "2026-11-15 09:00:00" };
    const { client } = fake([old, tx("71", order.code)]);
    expect(await pollSepay(client)).toEqual({ seen: 1, matched: 1 });
    expect(await db.payment.count()).toBe(1);
    expect(await db.billingCursor.findUniqueOrThrow({ where: { provider: "sepay" } })).toMatchObject({ lastTxId: "71" });
  });

  it("first poll with no order yet records nothing and only sets the cursor", async () => {
    const { client } = fake([tx("80", "x"), tx("81", "y")]);
    expect(await pollSepay(client)).toEqual({ seen: 0, matched: 0 });
    expect(await db.payment.count()).toBe(0);
    expect(await db.billingCursor.findUniqueOrThrow({ where: { provider: "sepay" } })).toMatchObject({ lastTxId: "81" });
  });

  it("a transaction already recorded by webhook is a duplicate, not a second renewal", async () => {
    const { user } = await authedUser();
    const order = await createOrder(user.id, "1m");
    await recordPayment({ provider: "sepay", providerTxId: "60", amountVnd: 99000, content: order.code, code: order.code, bankRef: "FT60", txAt: sepayTime("2027-01-01 10:00:00"), via: "webhook" });
    const { client } = fake([tx("60", order.code)]);
    expect(await pollSepay(client)).toEqual({ seen: 1, matched: 0 });
    expect(await db.entitlement.count()).toBe(1);
  });
});
