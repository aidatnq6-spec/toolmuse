import { describe, it, expect, beforeEach } from "vitest";
import { giftLibraryEmails } from "../../scripts/billing-gift-library-emails";
import { db } from "@/lib/db";
import { libraryAccess } from "@/lib/billing/entitlements";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

beforeEach(resetDb);

describe("gifting the old LIBRARY_EMAILS list", () => {
  it("gifts 30 days once to registered emails and reports the rest", async () => {
    const a = await authedUser("a@muse.vn");
    await authedUser("b@muse.vn");
    const now = new Date("2026-12-05T03:00:00Z");
    const first = await giftLibraryEmails(" A@muse.vn, b@muse.vn ,ai@muse.vn,, a@muse.vn", now);
    expect(first).toEqual({ gifted: ["a@muse.vn", "b@muse.vn"], skipped: [], missing: ["ai@muse.vn"] });
    const e = await db.entitlement.findFirstOrThrow({ where: { userId: a.user.id } });
    expect(e).toMatchObject({ kind: "gift", grantedBy: "LIBRARY_EMAILS" });
    expect(e.endsAt.getTime() - e.startsAt.getTime()).toBe(30 * 86_400_000);
    expect(await libraryAccess(a.user, now)).toMatchObject({ allowed: true, kind: "gift" });

    const second = await giftLibraryEmails("a@muse.vn,b@muse.vn,ai@muse.vn", now);
    expect(second).toEqual({ gifted: [], skipped: ["a@muse.vn", "b@muse.vn"], missing: ["ai@muse.vn"] });
    expect(await db.entitlement.count()).toBe(2);
  });
});
