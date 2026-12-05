import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

beforeEach(resetDb);

describe("billing plans", () => {
  it("resetDb leaves the three default plans", async () => {
    const plans = await db.plan.findMany({ orderBy: { sort: "asc" } });
    expect(plans.map((p) => [p.code, p.priceVnd, p.days])).toEqual([
      ["1m", 99000, 30],
      ["3m", 279000, 90],
      ["12m", 990000, 365],
    ]);
  });

  it("one trial per user is enforced by the database", async () => {
    const { user } = await authedUser();
    const now = new Date();
    const trial = { userId: user.id, kind: "trial", startsAt: now, endsAt: new Date(now.getTime() + 7 * 86_400_000) };
    await db.entitlement.create({ data: trial });
    await expect(db.entitlement.create({ data: trial })).rejects.toMatchObject({ code: "P2002" });
  });
});
