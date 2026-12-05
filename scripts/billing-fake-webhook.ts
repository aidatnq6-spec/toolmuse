/**
 * Sends a signed, SePay-shaped webhook to a local Muse, to try payments without SePay or a public address.
 *   npm run billing:fake-webhook -- <CODE> <AMOUNT> [TXID]
 * Prints only the HTTP status and Muse's answer; never the secret or the signature.
 */
import { signSepay } from "../src/lib/billing/sepay";

const [code, amount, txid] = process.argv.slice(2);
const secret = process.env.SEPAY_WEBHOOK_SECRET;
if (!code || !amount || !/^\d+$/.test(amount)) {
  console.error("Dùng: npm run billing:fake-webhook -- <MÃ ĐƠN> <SỐ TIỀN> [MÃ GIAO DỊCH]");
  process.exit(1);
}
if (!secret) {
  console.error("Chưa đặt SEPAY_WEBHOOK_SECRET trong .env");
  process.exit(1);
}
const id = Number(txid ?? Date.now());
const pad = (n: number) => String(n).padStart(2, "0");
const vn = new Date(Date.now() + 7 * 3600_000);
const date = `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}:${pad(vn.getUTCSeconds())}`;
const body = JSON.stringify({
  id,
  gateway: "FAKE",
  transactionDate: date,
  accountNumber: process.env.BANK_ACCOUNT ?? "",
  subAccount: "",
  code,
  content: `${code} chuyen tien thu`,
  transferType: "in",
  description: "webhook gia lap",
  transferAmount: Number(amount),
  accumulated: 0,
  referenceCode: `FAKE${id}`,
});
const ts = String(Math.floor(Date.now() / 1000));
const url = `${(process.env.MUSE_PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, "")}/api/billing/sepay`;
void (async () => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-sepay-signature": signSepay(secret, ts, body), "x-sepay-timestamp": ts }, body });
  console.log(res.status, await res.text());
})();
