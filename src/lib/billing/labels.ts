import type { Access } from "@/lib/billing/entitlements";

const DAY_MS = 86_400_000;

/** dd/MM/yyyy in Vietnam time, whatever the server's zone. */
export const vnDate = (d: Date | string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(d));

/** 279000 → "279.000đ". */
export const vnd = (n: number) => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}đ`;

const daysLeft = (until: Date, now: Date) => Math.ceil((until.getTime() - now.getTime()) / DAY_MS);

/** One line on what the user's subscription is now. */
export function accessLabel(a: Pick<Access, "kind" | "until">, now = new Date()): string {
  if (a.kind === "admin") return "Quản trị: không cần thuê bao";
  if (a.kind === "none" || !a.until) return "Chưa đăng ký";
  const until = new Date(a.until);
  if (a.kind === "expired") return `Hết hạn từ ${vnDate(until)}`;
  const left = `${vnDate(until)} (${daysLeft(until, now)} ngày)`;
  return a.kind === "trial" ? `Dùng thử đến ${left}` : `Còn hạn đến ${left}`;
}

/** The banner text in the last three days of a running subscription, else null. */
export function renewReminder(a: Pick<Access, "kind" | "until">, now = new Date()): string | null {
  if (!a.until || !(a.kind === "trial" || a.kind === "paid" || a.kind === "gift")) return null;
  const ms = new Date(a.until).getTime() - now.getTime();
  if (ms <= 0) return null;
  if (ms < DAY_MS) return "Thuê bao hết hạn hôm nay";
  const n = daysLeft(new Date(a.until), now);
  return n <= 3 ? `Thuê bao còn ${n} ngày` : null;
}
