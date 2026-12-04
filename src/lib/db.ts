import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

const g = globalThis as unknown as { __musePrisma?: PrismaClient };

function client(): PrismaClient {
  if (!g.__musePrisma) {
    g.__musePrisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
  }
  return g.__musePrisma;
}

/**
 * Lazily-created Prisma client: importing this module never reads env,
 * so `next build` can collect routes without runtime secrets.
 */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_t, key) {
    const c = client();
    const value = Reflect.get(c, key, c);
    return typeof value === "function" ? value.bind(c) : value;
  },
});
