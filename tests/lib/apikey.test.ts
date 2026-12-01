import { describe, it, expect, vi, beforeEach } from "vitest";

const list = vi.fn();
vi.mock("@/lib/google/client", () => ({ googleClient: () => ({ models: { list } }) }));

import { validateGoogleKey, KeyError } from "@/lib/apikey";

const KEY = "AIzaSyFAKEKEY0000000000000000000001234";

describe("validateGoogleKey", () => {
  beforeEach(() => {
    list.mockReset();
  });

  it("accepts a key Google answers for", async () => {
    list.mockResolvedValue({ page: [] });
    expect(await validateGoogleKey(KEY)).toEqual({ ok: true });
  });

  it("maps 400/401/403 to invalid", async () => {
    list.mockImplementation(async () => { throw Object.assign(new Error("API key not valid"), { status: 400 }); });
    expect(await validateGoogleKey(KEY)).toEqual({ ok: false, reason: "invalid" });
  });

  it("maps 429 to quota", async () => {
    list.mockImplementation(async () => { throw Object.assign(new Error("quota"), { status: 429 }); });
    expect(await validateGoogleKey(KEY)).toEqual({ ok: false, reason: "quota" });
  });

  it("maps errors without status to network", async () => {
    list.mockImplementation(async () => { throw new Error("fetch failed"); });
    expect(await validateGoogleKey(KEY)).toEqual({ ok: false, reason: "network" });
  });

  it("never logs the key even when Google echoes it", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    list.mockImplementation(async () => { throw Object.assign(new Error(`bad key ${KEY}`), { status: 403 }); });
    await validateGoogleKey(KEY);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).not.toContain(KEY);
    spy.mockRestore();
  });
});

describe("KeyError", () => {
  it("has a Vietnamese message that never contains the key", () => {
    const err = KeyError.fromGoogle(Object.assign(new Error(`invalid ${KEY}`), { status: 401 }), KEY);
    expect(err.reason).toBe("invalid");
    expect(err.message).toBe("API key không hợp lệ hoặc đã bị thu hồi, vui lòng kiểm tra ở Cài đặt");
    expect(err.userMessage).toBe(err.message);
    expect(err.message).not.toContain(KEY);
  });
});
