import { describe, it, expect } from "vitest";
import { encryptSecret, decryptSecret, last4, _encryptWithKey, _decryptWithKey } from "@/lib/crypto";

describe("secret encryption", () => {
  it("roundtrips", () => {
    expect(decryptSecret(encryptSecret("AIzaSy-secret"))).toBe("AIzaSy-secret");
  });
  it("produces different ciphertext for the same input", () => {
    expect(encryptSecret("same").equals(encryptSecret("same"))).toBe(false);
  });
  it("throws when one byte is flipped", () => {
    const blob = encryptSecret("value");
    blob[blob.length - 1] ^= 0xff;
    expect(() => decryptSecret(blob)).toThrow();
  });
  it("throws when decrypted with a different master key", () => {
    const blob = _encryptWithKey("value", Buffer.alloc(32, 1));
    expect(() => _decryptWithKey(blob, Buffer.alloc(32, 2))).toThrow();
  });
  it("last4 returns the final four characters", () => {
    expect(last4("AIzaSyABCD1234")).toBe("1234");
  });
});
