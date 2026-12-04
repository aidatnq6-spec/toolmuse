import { describe, it, expect } from "vitest";
import { queueOptions } from "@/lib/jobs/queue";

describe("queueOptions", () => {
  it("lets Veo and render jobs outlive the 15-minute generation timeout", () => {
    expect(queueOptions("scene_video").expireInSeconds).toBeGreaterThanOrEqual(1500);
    expect(queueOptions("render").expireInSeconds).toBeGreaterThanOrEqual(1200);
  });
  it("never retries automatically", () => {
    expect(queueOptions("script").retryLimit).toBe(0);
  });
});
