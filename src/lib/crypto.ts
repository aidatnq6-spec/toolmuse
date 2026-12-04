import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "@/lib/env";

const IV_LEN = 12;
const TAG_LEN = 16;

/** Layout: iv(12) | tag(16) | ciphertext */
export function _encryptWithKey(plain: string, key: Buffer): Buffer {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]);
}

export function _decryptWithKey(blob: Buffer, key: Buffer): string {
  const iv = blob.subarray(0, IV_LEN);
  const tag = blob.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(blob.subarray(IV_LEN + TAG_LEN)), decipher.final()]).toString("utf8");
}

const masterKey = () => Buffer.from(env.MUSE_MASTER_KEY, "base64");

export const encryptSecret = (plain: string): Buffer => _encryptWithKey(plain, masterKey());
export const decryptSecret = (blob: Buffer): string => _decryptWithKey(blob, masterKey());
export const last4 = (s: string): string => s.slice(-4);
