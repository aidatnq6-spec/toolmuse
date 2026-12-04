import { describe, it, expect, beforeEach } from "vitest";
import { isAdmin, parseAdminEmails, withAdmin } from "@/lib/admin/access";
import { db } from "@/lib/db";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { resetDb } from "../helpers/db";

beforeEach(resetDb);

describe("parseAdminEmails", () => {
  it("trims, lower-cases and drops empty entries", () => {
    expect(parseAdminEmails(" Boss@Muse.vn , x@y.vn ,")).toEqual(new Set(["boss@muse.vn", "x@y.vn"]));
  });
});

describe("isAdmin", () => {
  it("matches case-insensitively after trimming", () => {
    expect(isAdmin({ email: "BOSS@muse.vn" }, " Boss@Muse.vn ")).toBe(true);
  });
  it("is false when no admin is configured", () => {
    expect(isAdmin({ email: "a@b.vn" }, "")).toBe(false);
  });
  it("is false without a user", () => {
    expect(isAdmin(null, "boss@muse.vn")).toBe(false);
  });
});

describe("withAdmin", () => {
  const ok = async () => new Response("ok", { status: 200 });
  const req = (cookie?: string) => new Request("http://localhost/x", { headers: cookie ? { cookie } : {} });
  const login = async (email: string) => {
    const user = await db.user.create({ data: { email, passwordHash: "x" } });
    return `${SESSION_COOKIE}=${await createSession(user.id)}`;
  };

  it("hides the route from logged-out visitors with 404", async () => {
    expect((await withAdmin(req(), ok)).status).toBe(404);
  });
  it("hides the route from non-admins with 404", async () => {
    expect((await withAdmin(req(await login("a@b.vn")), ok)).status).toBe(404);
  });
  it("answers with a bare 404, not the app's JSON error that would reveal the route", async () => {
    const res = await withAdmin(req(), ok);
    expect(await res.text()).toBe("");
    expect(res.headers.get("content-type")).toBeNull();
  });
  it("runs the handler for an admin", async () => {
    expect((await withAdmin(req(await login("boss@muse.vn")), ok)).status).toBe(200);
  });
});
