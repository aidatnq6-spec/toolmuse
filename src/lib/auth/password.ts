import { hash, verify } from "@node-rs/argon2";

export const hashPassword = (p: string): Promise<string> => hash(p);

export async function verifyPassword(passwordHash: string, p: string): Promise<boolean> {
  try {
    return await verify(passwordHash, p);
  } catch {
    return false;
  }
}
