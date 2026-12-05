import { env } from "@/lib/env";
import { recordPayment } from "@/lib/billing/payments";
import { fromSepayWebhook, verifySepay } from "@/lib/billing/sepay";

const answer = (success: boolean, status = 200) => Response.json({ success }, { status });

/** SePay calls this for every bank transaction. 200 {"success":true} tells it to stop retrying. */
export async function POST(req: Request) {
  const secret = env.SEPAY_WEBHOOK_SECRET;
  if (!secret) return answer(false, 503);
  const raw = await req.text();
  // Logged (never the body, signature or secret) so a wrong secret or a changed SePay format does not fail silently.
  if (!verifySepay(raw, req.headers, secret)) {
    console.warn("[billing] webhook rejected: bad signature");
    return answer(false, 401);
  }
  let input;
  try {
    input = fromSepayWebhook(JSON.parse(raw));
  } catch {
    console.warn("[billing] webhook rejected: unreadable body");
    return answer(false, 400);
  }
  if (!input) return answer(true);
  try {
    await recordPayment(input);
    return answer(true);
  } catch (e) {
    console.error(`[billing] webhook failed: ${(e as Error)?.name ?? "Error"}`);
    return answer(false, 500);
  }
}
