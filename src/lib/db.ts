import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

const g = globalThis as unknown as { __musePrisma?: PrismaClient };

export const db: PrismaClient =
  g.__musePrisma ?? new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });

if (process.env.NODE_ENV !== "production") g.__musePrisma = db;
