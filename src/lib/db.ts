import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

const g = globalThis as unknown as { __musePrisma?: PrismaClient; __musePrismaClass?: unknown };

/**
 * One client per process, kept on globalThis so `next dev` reloads do not open new pools. After `prisma generate`
 * the reloaded module brings a new PrismaClient class: the old instance lacks the new models, so it is replaced.
 */
function client(): PrismaClient {
  if (!g.__musePrisma || g.__musePrismaClass !== PrismaClient) {
    g.__musePrisma?.$disconnect().catch(() => {});
    g.__musePrisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
    g.__musePrismaClass = PrismaClient;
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
