import { describe, it, expect, vi, beforeEach } from "vitest";
import { KeyError, saveUserKey } from "@/lib/apikey";
import { MSG, UserError } from "@/lib/google/errors";
import { OR_MSG } from "@/lib/openrouter/video";
import { canFallBack, withOpenRouterFallback } from "@/lib/openrouter/fallback";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

const OR_KEY = "sk-or-v1-abcdefghijklmnopqrstuvwxyz0001";
beforeEach(resetDb);

async function userWith(orKey: boolean) {
  const { user } = await authedUser();
  if (orKey) await saveUserKey(user.id, OR_KEY, "openrouter");
  return user;
}

describe("canFallBack", () => {
  it("is true for quota, bad key, no credit and unavailable model", () => {
    expect([new KeyError("quota"), new KeyError("invalid"), new UserError(MSG.noCredit), new UserError(MSG.noModel)].map(canFallBack)).toEqual([true, true, true, true]);
  });
  it("is false for network, blocked content, busy and unknown errors", () => {
    expect([new KeyError("network"), new UserError(MSG.blockedScene), new UserError(MSG.busy), new Error("x")].map(canFallBack)).toEqual([false, false, false, false]);
  });
});

describe("withOpenRouterFallback", () => {
  it("returns Google's result with via google", async () => {
    const user = await userWith(true);
    const or = vi.fn();
    expect(await withOpenRouterFallback(user.id, async () => "g", or)).toEqual({ value: "g", via: "google" });
    expect(or).not.toHaveBeenCalled();
  });

  it("on quota with an OpenRouter key, calls OpenRouter with that key", async () => {
    const user = await userWith(true);
    const or = vi.fn(async () => "or");
    const res = await withOpenRouterFallback(user.id, async () => Promise.reject(new KeyError("quota")), or);
    expect(res).toEqual({ value: "or", via: "openrouter" });
    expect(or).toHaveBeenCalledWith(OR_KEY);
  });

  it("without an OpenRouter key, rethrows the Google error", async () => {
    const user = await userWith(false);
    const err = new KeyError("quota");
    await expect(withOpenRouterFallback(user.id, async () => Promise.reject(err), vi.fn())).rejects.toBe(err);
  });

  it("blocked content is not retried on OpenRouter", async () => {
    const user = await userWith(true);
    const or = vi.fn();
    await expect(withOpenRouterFallback(user.id, async () => Promise.reject(new UserError(MSG.blockedScene)), or)).rejects.toMatchObject({ userMessage: MSG.blockedScene });
    expect(or).not.toHaveBeenCalled();
  });

  it("OpenRouter's own error is what the user sees", async () => {
    const user = await userWith(true);
    await expect(
      withOpenRouterFallback(user.id, async () => Promise.reject(new UserError(MSG.noCredit)), async () => Promise.reject(new UserError(OR_MSG.noCredit))),
    ).rejects.toMatchObject({ userMessage: OR_MSG.noCredit });
  });
});
