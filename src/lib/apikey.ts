import { db } from "@/lib/db";
import { decryptSecret, encryptSecret, last4 } from "@/lib/crypto";
import { googleClient } from "@/lib/google/client";

export type KeyReason = "invalid" | "quota" | "network";

const MESSAGES: Record<KeyReason, string> = {
  invalid: "API key không hợp lệ hoặc đã bị thu hồi, vui lòng kiểm tra ở Cài đặt",
  quota: "Hết hạn mức Google, thử lại sau ít phút",
  network: "Không kết nối được Google, vui lòng thử lại",
};

export function keyReason(err: unknown): KeyReason {
  const status = (err as { status?: number })?.status;
  if (status === 400 || status === 401 || status === 403) return "invalid";
  if (status === 429) return "quota";
  return "network";
}

export class KeyError extends Error {
  readonly userMessage: string;
  constructor(readonly reason: KeyReason) {
    super(MESSAGES[reason]);
    this.name = "KeyError";
    this.userMessage = MESSAGES[reason];
  }
  /** Build from a Google SDK error. The original message is dropped because Google may echo the key. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  static fromGoogle(err: unknown, _apiKey: string): KeyError {
    return new KeyError(keyReason(err));
  }
}

/** Removes every occurrence of `secret` from `text`. */
export const redact = (text: string, secret: string) => (secret ? text.split(secret).join("[REDACTED]") : text);

export async function validateGoogleKey(
  apiKey: string,
): Promise<{ ok: true } | { ok: false; reason: KeyReason }> {
  try {
    await googleClient(apiKey).models.list({ config: { pageSize: 1 } });
    return { ok: true };
  } catch (err) {
    const reason = keyReason(err);
    console.error(`[apikey] validation failed (${reason}):`, redact(String((err as Error)?.message ?? err), apiKey));
    return { ok: false, reason };
  }
}

export async function saveUserKey(userId: string, apiKey: string): Promise<void> {
  const data = { ciphertext: new Uint8Array(encryptSecret(apiKey)), last4: last4(apiKey) };
  await db.apiKey.upsert({ where: { userId }, create: { userId, ...data }, update: data });
}

/** Server-only: decrypted key or null. */
export async function getUserKey(userId: string): Promise<string | null> {
  const row = await db.apiKey.findUnique({ where: { userId } });
  return row ? decryptSecret(Buffer.from(row.ciphertext)) : null;
}

export async function getUserKeyLast4(userId: string): Promise<string | null> {
  return (await db.apiKey.findUnique({ where: { userId }, select: { last4: true } }))?.last4 ?? null;
}
