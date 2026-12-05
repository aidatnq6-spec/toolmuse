import { describe, it, expect, beforeEach } from "vitest";
import { GET as overviewRoute } from "@/app/api/admin/billing/route";
import { PATCH as planRoute } from "@/app/api/admin/billing/plans/[code]/route";
import { POST as paymentRoute } from "@/app/api/admin/billing/payments/[id]/route";
import { POST as giftRoute } from "@/app/api/admin/billing/gifts/route";
import { db } from "@/lib/db";
import { createOrder } from "@/lib/billing/orders";
import { recordPayment, type PaymentInput } from "@/lib/billing/payments";
import { libraryAccess } from "@/lib/billing/entitlements";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { json } from "../helpers/library";

beforeEach(resetDb);

let n = 0;
const pay = (over: Partial<PaymentInput>): PaymentInput => ({
  provider: "sepay",
  providerTxId: String(++n),
  amountVnd: 99000,
  content: "",
  code: null,
  bankRef: null,
  txAt: new Date(),
  via: "webhook",
  ...over,
});
const act = (cookie: string, id: string, body: unknown) => paymentRoute(json(cookie, "POST", body), ctx({ id }));

describe("admin billing", () => {
  it("admin-only: others get 404", async () => {
    const { cookie } = await authedUser("khach@muse.vn");
    expect((await overviewRoute(new Request("http://localhost/x", { headers: { cookie } }))).status).toBe(404);
    expect((await planRoute(json(cookie, "PATCH", { priceVnd: 1 }), ctx({ code: "1m" }))).status).toBe(404);
    expect((await giftRoute(json(cookie, "POST", { email: "khach@muse.vn", days: 30 }))).status).toBe(404);
    expect((await act(cookie, "x", { kind: "ignored" })).status).toBe(404);
  });

  it("edits a plan; refuses two enabled plans at one price", async () => {
    const { cookie } = await authedUser("boss@muse.vn");
    expect((await planRoute(json(cookie, "PATCH", { priceVnd: 89000, days: 31 }), ctx({ code: "1m" }))).status).toBe(200);
    expect(await db.plan.findUniqueOrThrow({ where: { code: "1m" } })).toMatchObject({ priceVnd: 89000, days: 31 });
    const clash = await planRoute(json(cookie, "PATCH", { priceVnd: 279000 }), ctx({ code: "1m" }));
    expect(clash.status).toBe(400);
    expect(await clash.json()).toEqual({ error: "Hai gói đang bật không được trùng giá" });
    expect((await planRoute(json(cookie, "PATCH", { priceVnd: 0 }), ctx({ code: "1m" }))).status).toBe(400);
  });

  it("assigns an underpaid payment to the customer's pending order", async () => {
    const boss = await authedUser("boss@muse.vn");
    const k = await authedUser("khach@muse.vn");
    const order = await createOrder(k.user.id, "1m");
    const { payment } = await recordPayment(pay({ code: order.code, amountVnd: 90000 }));
    expect(payment?.status).toBe("review");
    const overview = (await (await overviewRoute(new Request("http://localhost/x", { headers: { cookie: boss.cookie } }))).json()) as {
      review: { id: string; orderId: string; order: { code: string; status: string; user: { email: string } } }[];
    };
    expect(overview.review.map((p) => p.id)).toEqual([payment!.id]);
    expect(overview.review[0]).toMatchObject({ orderId: order.id, order: { code: order.code, status: "pending", user: { email: "khach@muse.vn" } } });
    expect((await act(boss.cookie, payment!.id, { kind: "assign", email: "Khach@Muse.vn", orderId: order.id })).status).toBe(200);
    expect(await db.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "paid", paymentId: payment!.id });
    expect(await db.payment.findUniqueOrThrow({ where: { id: payment!.id } })).toMatchObject({ status: "matched", orderId: order.id });
    expect(await db.entitlement.findFirstOrThrow()).toMatchObject({ kind: "paid", orderId: order.id, paymentId: payment!.id });
  });

  it("assigns an unknown-code payment by email and plan", async () => {
    const boss = await authedUser("boss@muse.vn");
    const k = await authedUser("khach@muse.vn");
    const { payment } = await recordPayment(pay({ content: "chuyen tien muse" }));
    expect((await act(boss.cookie, payment!.id, { kind: "assign", email: "khach@muse.vn", planCode: "3m" })).status).toBe(200);
    const e = await db.entitlement.findFirstOrThrow();
    expect(e).toMatchObject({ kind: "paid", paymentId: payment!.id, grantedBy: "boss@muse.vn", userId: k.user.id });
    expect(e.endsAt.getTime() - e.startsAt.getTime()).toBe(90 * 86_400_000);
    const missing = await act(boss.cookie, (await recordPayment(pay({}))).payment!.id, { kind: "assign", email: "ai@muse.vn", days: 30 });
    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({ error: "Email này chưa đăng ký" });
  });

  it("marks a payment refunded or ignored, and refuses to handle it twice", async () => {
    const boss = await authedUser("boss@muse.vn");
    const a = (await recordPayment(pay({}))).payment!;
    const b = (await recordPayment(pay({}))).payment!;
    expect((await act(boss.cookie, a.id, { kind: "refunded", note: "đã trả lại" })).status).toBe(200);
    expect((await act(boss.cookie, b.id, { kind: "ignored" })).status).toBe(200);
    expect(await db.payment.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ status: "refunded", note: "đã trả lại" });
    const again = await act(boss.cookie, a.id, { kind: "ignored" });
    expect(again.status).toBe(400);
    expect(await again.json()).toEqual({ error: "Giao dịch đã xử lý" });
  });

  it("gifts days; refuses an unregistered email", async () => {
    const boss = await authedUser("boss@muse.vn");
    const k = await authedUser("khach@muse.vn");
    expect((await giftRoute(json(boss.cookie, "POST", { email: "khach@muse.vn", days: 14 }))).status).toBe(200);
    expect(await libraryAccess(k.user)).toMatchObject({ kind: "gift", allowed: true });
    expect(await db.entitlement.findFirstOrThrow()).toMatchObject({ grantedBy: "boss@muse.vn" });
    const res = await giftRoute(json(boss.cookie, "POST", { email: "ai@muse.vn", days: 14 }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Email này chưa đăng ký" });
    expect((await giftRoute(json(boss.cookie, "POST", { email: "khach@muse.vn", days: 4000 }))).status).toBe(400);
  });
});
