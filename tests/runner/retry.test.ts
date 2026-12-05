import { describe, it, expect, vi } from "vitest";
import { untilOk } from "@/runner/retry";

describe("untilOk", () => {
  it("keeps trying until Muse answers, reporting each failure", async () => {
    let calls = 0;
    const onError = vi.fn();
    const value = await untilOk(async () => {
      if (++calls < 3) throw new Error("ECONNREFUSED");
      return "ok";
    }, onError, 1);
    expect(value).toBe("ok");
    expect(calls).toBe(3);
    expect(onError).toHaveBeenCalledTimes(2);
  });
});
