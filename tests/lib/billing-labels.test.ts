import { describe, it, expect } from "vitest";
import { accessLabel, renewReminder, vnd } from "@/lib/billing/labels";
import type { Access } from "@/lib/billing/entitlements";

// 10:00 on 5 Dec 2026, Vietnam time.
const now = new Date("2026-12-05T03:00:00Z");
const DAY = 86_400_000;
const at = (ms: number) => new Date(now.getTime() + ms);
const access = (kind: Access["kind"], until: Date | null): Access => ({
  allowed: kind !== "expired" && kind !== "none",
  kind,
  until,
  canUploadPrivate: kind === "paid" || kind === "gift" || kind === "admin",
  trialUsed: false,
});

describe("billing labels", () => {
  it("describes every kind of access", () => {
    expect(accessLabel(access("trial", at(7 * DAY)), now)).toBe("Dùng thử đến 12/12/2026 (7 ngày)");
    expect(accessLabel(access("paid", at(30 * DAY)), now)).toBe("Còn hạn đến 04/01/2027 (30 ngày)");
    expect(accessLabel(access("gift", at(DAY / 2)), now)).toBe("Còn hạn đến 05/12/2026 (1 ngày)");
    // 23:30 UTC on 1 Dec is already 2 Dec in Vietnam.
    expect(accessLabel(access("expired", new Date("2026-12-01T23:30:00Z")), now)).toBe("Hết hạn từ 02/12/2026");
    expect(accessLabel(access("none", null), now)).toBe("Chưa đăng ký");
    expect(accessLabel(access("admin", null), now)).toBe("Quản trị: không cần thuê bao");
  });

  it("reminds only in the last three days", () => {
    expect(renewReminder(access("paid", at(10 * DAY)), now)).toBeNull();
    expect(renewReminder(access("trial", at(3 * DAY)), now)).toBe("Thuê bao còn 3 ngày");
    expect(renewReminder(access("gift", at(2.2 * DAY)), now)).toBe("Thuê bao còn 3 ngày");
    expect(renewReminder(access("paid", at(5 * 3600_000)), now)).toBe("Thuê bao hết hạn hôm nay");
    expect(renewReminder(access("expired", at(-DAY)), now)).toBeNull();
    expect(renewReminder(access("admin", null), now)).toBeNull();
  });

  it("formats money the Vietnamese way", () => {
    expect(vnd(279000)).toBe("279.000đ");
    expect(vnd(990000)).toBe("990.000đ");
  });
});
