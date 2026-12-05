import { describe, it, expect, beforeEach, vi } from "vitest";

vi.hoisted(() => {
  process.env.BANK_ACCOUNT = "";
});

import { POST as createOrderRoute } from "@/app/api/billing/orders/route";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { json } from "../helpers/library";

beforeEach(resetDb);

describe("billing without bank details", () => {
  it("refuses to sell when the bank is not configured", async () => {
    const { cookie } = await authedUser();
    const res = await createOrderRoute(json(cookie, "POST", { plan: "1m" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Chưa cấu hình thanh toán" });
  });
});
