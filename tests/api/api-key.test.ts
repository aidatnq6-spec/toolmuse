import { describe, it, expect, vi, beforeEach } from "vitest";

const list = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { list } }) }));

import { GET, POST } from "@/app/api/api-key/route";
import { db } from "@/lib/db";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetDb } from "../helpers/db";

const KEY = "AIzaSyFAKEKEY0000000000000000000001234";

async function authed() {
  const user = await db.user.create({ data: { email: "a@b.vn", passwordHash: "x" } });
  const token = await createSession(user.id);
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}

const req = (method: string, cookie?: string, body?: unknown) =>
  new Request("http://localhost/api/api-key", {
    method,
    headers: { ...(cookie ? { cookie } : {}), "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

describe("/api/api-key", () => {
  beforeEach(async () => {
    await resetDb();
    list.mockReset();
  });

  it("returns 401 without a session", async () => {
    expect((await GET(req("GET"))).status).toBe(401);
  });

  it("rejects a key Google refuses with 400 and a Vietnamese message", async () => {
    const { cookie } = await authed();
    list.mockImplementation(async () => { throw Object.assign(new Error("bad"), { status: 400 }); });
    const res = await POST(req("POST", cookie, { apiKey: KEY }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("API key không hợp lệ");
    expect(await db.apiKey.count()).toBe(0);
  });

  it("stores a valid key encrypted and only returns last4", async () => {
    const { cookie } = await authed();
    list.mockResolvedValue({ page: [] });
    expect((await POST(req("POST", cookie, { apiKey: KEY }))).status).toBe(200);
    const row = await db.apiKey.findFirstOrThrow();
    expect(Buffer.from(row.ciphertext).toString("utf8")).not.toContain(KEY);
    const body = await (await GET(req("GET", cookie))).json();
    expect(body).toEqual({ last4: "1234" });
  });
});
