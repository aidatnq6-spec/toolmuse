import { describe, it, expect, beforeEach } from "vitest";
import { grantDays, libraryAccess, startTrial } from "@/lib/billing/entitlements";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

beforeEach(resetDb);

const now = new Date("2027-01-01T00:00:00Z");
const DAY = 86_400_000;
const at = (days: number) => new Date(now.getTime() + days * DAY);

describe("libraryAccess", () => {
  it("no entitlements → none, not allowed", async () => {
    const { user } = await authedUser();
    expect(await libraryAccess(user, now)).toEqual({ allowed: false, kind: "none", until: null, canUploadPrivate: false, trialUsed: false });
  });

  it("admin is always allowed and may upload", async () => {
    const { user } = await authedUser("boss@muse.vn");
    expect(await libraryAccess(user, now)).toMatchObject({ allowed: true, kind: "admin", until: null, canUploadPrivate: true });
  });

  it("a trial allows use but not private uploads", async () => {
    const { user } = await authedUser();
    expect(await startTrial(user.id, now)).toEqual({ ok: true, until: at(7) });
    expect(await libraryAccess(user, now)).toEqual({ allowed: true, kind: "trial", until: at(7), canUploadPrivate: false, trialUsed: true });
  });

  it("paying during a trial grants paid rights at once and stacks after the trial", async () => {
    const { user } = await authedUser();
    await startTrial(user.id, now);
    await grantDays({ userId: user.id, kind: "paid", days: 30 }, now);
    expect(await libraryAccess(user, now)).toMatchObject({ allowed: true, kind: "paid", canUploadPrivate: true, until: at(37) });
  });

  it("a second trial is refused", async () => {
    const { user } = await authedUser();
    await startTrial(user.id, now);
    expect(await startTrial(user.id, at(30))).toEqual({ ok: false, status: 409, error: "Bạn đã dùng thử rồi" });
  });

  it("no trial while a paid period runs", async () => {
    const { user } = await authedUser();
    await grantDays({ userId: user.id, kind: "paid", days: 30 }, now);
    expect(await startTrial(user.id, now)).toEqual({ ok: false, status: 409, error: "Bạn đang có thuê bao còn hạn" });
  });

  it("expired after the last period ends", async () => {
    const { user } = await authedUser();
    await grantDays({ userId: user.id, kind: "gift", days: 1 }, now);
    expect(await libraryAccess(user, at(2))).toMatchObject({ allowed: false, kind: "expired", until: at(1), canUploadPrivate: false });
  });

  it("two grants at once stack instead of overlapping", async () => {
    const { user } = await authedUser();
    await Promise.all([grantDays({ userId: user.id, kind: "paid", days: 30 }, now), grantDays({ userId: user.id, kind: "paid", days: 30 }, now)]);
    expect((await libraryAccess(user, now)).until).toEqual(at(60));
  });
});
