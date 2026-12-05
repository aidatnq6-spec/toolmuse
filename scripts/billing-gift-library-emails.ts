/**
 * One-off move from the old LIBRARY_EMAILS allow-list to subscriptions: 30 free days, once, to each listed email
 * that has an account. Safe to run again: an email already gifted this way is skipped.
 *   LIBRARY_EMAILS=a@x.vn,b@y.vn npm run billing:gift-library-emails
 */
import { db } from "../src/lib/db";
import { grantDays } from "../src/lib/billing/entitlements";

const GRANTED_BY = "LIBRARY_EMAILS";
const DAYS = 30;

export async function giftLibraryEmails(raw: string, now = new Date()): Promise<{ gifted: string[]; skipped: string[]; missing: string[] }> {
  const emails = [...new Set(raw.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const result = { gifted: [] as string[], skipped: [] as string[], missing: [] as string[] };
  for (const email of emails) {
    const user = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) {
      result.missing.push(email);
      continue;
    }
    if (await db.entitlement.findFirst({ where: { userId: user.id, grantedBy: GRANTED_BY }, select: { id: true } })) {
      result.skipped.push(email);
      continue;
    }
    await grantDays({ userId: user.id, kind: "gift", days: DAYS, grantedBy: GRANTED_BY }, now);
    result.gifted.push(email);
  }
  return result;
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("scripts/billing-gift-library-emails.ts")) {
  void (async () => {
    const raw = process.env.LIBRARY_EMAILS ?? "";
    if (!raw.trim()) {
      console.error("Chưa đặt LIBRARY_EMAILS (danh sách email, cách nhau bằng dấu phẩy)");
      process.exit(1);
    }
    const r = await giftLibraryEmails(raw);
    console.log(`Đã tặng ${DAYS} ngày: ${r.gifted.join(", ") || "(không có)"}`);
    console.log(`Đã tặng từ trước, bỏ qua: ${r.skipped.join(", ") || "(không có)"}`);
    console.log(`Chưa có tài khoản: ${r.missing.join(", ") || "(không có)"}`);
    await db.$disconnect();
  })();
}
