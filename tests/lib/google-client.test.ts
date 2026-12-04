import { describe, it, expect } from "vitest";
import { googleClientOptions } from "@/lib/google/client";
import { mapGoogleError } from "@/lib/google/errors";

describe("googleClientOptions", () => {
  it("uses the v1beta API (Gemini Omni video via Interactions is v1beta-only)", () => {
    expect(googleClientOptions("k").httpOptions).toMatchObject({ apiVersion: "v1beta", timeout: 60_000 });
  });
});

describe("mapGoogleError for unknown models", () => {
  it("says the model is not available instead of blaming the network", () => {
    const e = Object.assign(new Error("Model 'x' not found"), { status: 404 });
    expect(mapGoogleError(e).userMessage).toBe("Mô hình Google này không dùng được với tài khoản của bạn");
  });
});
