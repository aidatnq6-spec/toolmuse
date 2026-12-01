import { describe, it, expect, beforeEach } from "vitest";
import { POST } from "@/app/api/auth/[action]/route";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";

const call = (action: string, body?: unknown, cookie?: string) =>
  POST(
    new Request(`http://localhost/api/auth/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
    { params: Promise.resolve({ action }) },
  );

describe("/api/auth", () => {
  beforeEach(resetDb);

  it("registers a user and sets the session cookie", async () => {
    const res = await call("dang-ky", { email: "Chi@Shop.vn", password: "matkhau123" });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/^muse_session=.+HttpOnly/);
    expect(await db.user.count({ where: { email: "chi@shop.vn" } })).toBe(1);
  });

  it("rejects a password shorter than 8 characters", async () => {
    const res = await call("dang-ky", { email: "a@b.vn", password: "1234567" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Mật khẩu cần ít nhất 8 ký tự");
  });

  it("rejects a duplicate email with 409", async () => {
    await call("dang-ky", { email: "a@b.vn", password: "matkhau123" });
    expect((await call("dang-ky", { email: "A@b.vn", password: "matkhau123" })).status).toBe(409);
  });

  it("logs in with the right password and refuses a wrong one", async () => {
    await call("dang-ky", { email: "a@b.vn", password: "matkhau123" });
    expect((await call("dang-nhap", { email: "a@b.vn", password: "matkhau123" })).status).toBe(200);
    const bad = await call("dang-nhap", { email: "a@b.vn", password: "sai-mat-khau" });
    expect(bad.status).toBe(401);
    expect((await bad.json()).error).toBe("Email hoặc mật khẩu không đúng");
  });

  it("logs out by clearing the cookie and the session", async () => {
    const reg = await call("dang-ky", { email: "a@b.vn", password: "matkhau123" });
    const cookie = reg.headers.get("set-cookie")!.split(";")[0];
    const out = await call("dang-xuat", undefined, cookie);
    expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    expect(await db.session.count()).toBe(0);
  });
});
