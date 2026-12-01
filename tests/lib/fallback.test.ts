import { describe, it, expect, vi } from "vitest";
import { withModelFallback, parseModelList } from "@/lib/google/fallback";
import { mapGoogleError } from "@/lib/google/errors";

const err = (status: number) => Object.assign(new Error(`e${status}`), { status });

describe("parseModelList", () => {
  it("splits a comma-separated env value", () => {
    expect(parseModelList("gemini-3.5-flash, gemini-3.5-flash-lite")).toEqual(["gemini-3.5-flash", "gemini-3.5-flash-lite"]);
  });
});

describe("withModelFallback", () => {
  it("moves to the next model when one is overloaded (503)", async () => {
    const fn = vi.fn(async (model: string) => {
      if (model === "a") throw err(503);
      return `ok:${model}`;
    });
    expect(await withModelFallback(["a", "b"], fn)).toBe("ok:b");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("also falls back on 429, 404 and timeouts", async () => {
    for (const e of [err(429), err(404), Object.assign(new Error("timed out"), { name: "TimeoutError" })]) {
      const fn = vi.fn(async (model: string) => {
        if (model === "a") throw e;
        return model;
      });
      expect(await withModelFallback(["a", "b"], fn)).toBe("b");
    }
  });

  it("falls back on network errors that carry no status", async () => {
    const fn = vi.fn(async (model: string) => {
      if (model === "a") throw new TypeError("fetch failed");
      return model;
    });
    expect(await withModelFallback(["a", "b"], fn)).toBe("b");
  });

  it("does not fall back when the account has no prepaid credit (402)", async () => {
    const fn = vi.fn(async () => {
      throw err(402);
    });
    await expect(withModelFallback(["a", "b"], fn)).rejects.toMatchObject({ status: 402 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not fall back on a bad request", async () => {
    const fn = vi.fn(async () => {
      throw err(400);
    });
    await expect(withModelFallback(["a", "b"], fn)).rejects.toMatchObject({ status: 400 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not fall back on a bad key and throws the original error", async () => {
    const fn = vi.fn(async () => {
      throw err(401);
    });
    await expect(withModelFallback(["a", "b"], fn)).rejects.toMatchObject({ status: 401 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("throws the last error when every model fails", async () => {
    await expect(withModelFallback(["a", "b"], async () => { throw err(503); })).rejects.toMatchObject({ status: 503 });
  });
});

describe("mapGoogleError for overload", () => {
  it("tells the user Google is busy on 503", () => {
    expect(mapGoogleError(err(503)).userMessage).toBe("Google đang quá tải, vui lòng thử lại sau ít phút");
  });
});
