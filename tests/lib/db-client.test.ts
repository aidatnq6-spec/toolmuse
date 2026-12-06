import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@prisma/adapter-pg", () => ({ PrismaPg: class {} }));

/** Loads src/lib/db.ts fresh, as `next dev` does after `prisma generate`, with a given generated client class. */
async function loadWith(Client: new () => object) {
  vi.resetModules();
  vi.doMock("@/generated/prisma/client", () => ({ PrismaClient: Client }));
  return (await import("@/lib/db")).db as unknown as Record<string, unknown>;
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).__musePrisma;
  delete (globalThis as Record<string, unknown>).__musePrismaClass;
});

describe("db", () => {
  it("keeps one client across reloads of the same generated client", async () => {
    class Old { id = Math.random(); $disconnect = async () => {}; }
    const a = (await loadWith(Old)).id;
    const b = (await loadWith(Old)).id;
    expect(a).toBe(b);
  });

  it("makes a new client once the Prisma client was generated again (new models)", async () => {
    class Old { $disconnect = vi.fn(async () => {}); }
    class New { imageSet = "model"; $disconnect = async () => {}; }
    expect((await loadWith(Old)).imageSet).toBeUndefined();
    expect((await loadWith(New)).imageSet).toBe("model");
  });
});
