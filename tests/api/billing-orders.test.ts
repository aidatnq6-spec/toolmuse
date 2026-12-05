import { describe, it, expect, beforeEach } from "vitest";
import { POST as createOrderRoute } from "@/app/api/billing/orders/route";
import { GET as getOrderRoute } from "@/app/api/billing/orders/[id]/route";
import { POST as trialRoute } from "@/app/api/billing/trial/route";
import { GET as statusRoute } from "@/app/api/billing/status/route";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { json } from "../helpers/library";

beforeEach(resetDb);

type OrderView = { id: string; code: string; plan: string; amountVnd: number; status: string; expiresAt: string; qrUrl: string; bank: { code: string; account: string; holder: string } };
const order = async (cookie: string, plan: string) => (await (await createOrderRoute(json(cookie, "POST", { plan }))).json()) as OrderView;
const get = (cookie: string, id: string) => getOrderRoute(new Request("http://localhost/x", { headers: { cookie } }), ctx({ id }));

describe("billing orders", () => {
  it("creates an order with a readable code, the plan's price and a QR link", async () => {
    const { cookie } = await authedUser();
    const before = Date.now();
    const o = await order(cookie, "3m");
    expect(o).toMatchObject({ plan: "3 tháng", amountVnd: 279000, status: "pending", bank: { code: "MB", account: "0123456789", holder: "NGUYEN VAN MUSE" } });
    expect(o.code).toMatch(/^MUSE[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    const q = new URL(o.qrUrl);
    expect(q.origin + q.pathname).toBe("https://vietqr.app/img");
    expect(Object.fromEntries(q.searchParams)).toMatchObject({ acc: "0123456789", bank: "MB", amount: "279000", des: o.code, template: "compact" });
    const ttl = new Date(o.expiresAt).getTime() - before;
    expect(ttl).toBeGreaterThan(24 * 3600_000 - 5000);
    expect(ttl).toBeLessThanOrEqual(24 * 3600_000 + 5000);
  });

  it("keeps the price the order was made at", async () => {
    const { cookie } = await authedUser();
    const o = await order(cookie, "3m");
    await db.plan.update({ where: { code: "3m" }, data: { priceVnd: 120000 } });
    expect(await (await get(cookie, o.id)).json()).toMatchObject({ amountVnd: 279000 });
  });

  it("refuses an unknown or switched-off plan", async () => {
    const { cookie } = await authedUser();
    await db.plan.update({ where: { code: "12m" }, data: { enabled: false } });
    for (const plan of ["12m", "99m"]) {
      const res = await createOrderRoute(json(cookie, "POST", { plan }));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Gói không hợp lệ" });
    }
  });

  it("a fourth pending order cancels the oldest", async () => {
    const { cookie } = await authedUser();
    const first = await order(cookie, "1m");
    for (let i = 0; i < 3; i++) await order(cookie, "1m");
    expect((await db.order.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("cancelled");
    expect(await db.order.count({ where: { status: "pending" } })).toBe(3);
  });

  it("orders are private to their owner", async () => {
    const a = await authedUser("a@muse.vn");
    const b = await authedUser("b@muse.vn");
    const o = await order(a.cookie, "1m");
    expect((await get(b.cookie, o.id)).status).toBe(404);
    expect((await get(a.cookie, o.id)).status).toBe(200);
  });

  it("shows an unpaid order past its 24 hours as expired", async () => {
    const { cookie } = await authedUser();
    const o = await order(cookie, "1m");
    await db.order.update({ where: { id: o.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await (await get(cookie, o.id)).json()).toMatchObject({ status: "expired" });
  });

  it("trial once, then 409", async () => {
    const { cookie } = await authedUser();
    const first = await trialRoute(json(cookie, "POST"));
    expect(first.status).toBe(200);
    expect(await first.json()).toHaveProperty("until");
    const again = await trialRoute(json(cookie, "POST"));
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "Bạn đã dùng thử rồi" });
  });

  it("status lists enabled plans, the open order and paid history", async () => {
    const { user, cookie } = await authedUser();
    await db.plan.update({ where: { code: "12m" }, data: { enabled: false } });
    const o = await order(cookie, "1m");
    const paid = await order(cookie, "3m");
    await db.order.update({ where: { id: paid.id }, data: { status: "paid", paidAt: new Date() } });
    const s = (await (await statusRoute(new Request("http://localhost/x", { headers: { cookie } }))).json()) as {
      access: { kind: string };
      plans: { code: string }[];
      bankConfigured: boolean;
      openOrder: { id: string } | null;
      history: { plan: string; amountVnd: number; status: string }[];
    };
    expect(s.access.kind).toBe("none");
    expect(s.plans.map((p) => p.code)).toEqual(["1m", "3m"]);
    expect(s.bankConfigured).toBe(true);
    expect(s.openOrder?.id).toBe(o.id);
    expect(s.history).toMatchObject([{ plan: "3 tháng", amountVnd: 279000, status: "paid" }]);
    expect(user.id).toBeTruthy();
  });
});
