import { describe, it, expect } from "vitest";
import { imageCardState } from "@/lib/images/view";

describe("imageCardState", () => {
  it("keeps the old picture but shows why a redraw or text edit failed", () => {
    expect(imageCardState({ status: "failed", url: "u", error: "Google từ chối" })).toEqual({ picture: true, spinner: null, error: "Google từ chối" });
  });
  it("shows a failure without a picture, with a default reason", () => {
    expect(imageCardState({ status: "failed" })).toEqual({ picture: false, spinner: null, error: "Lỗi, vui lòng tạo lại" });
  });
  it("shows a spinner while working and the picture when done", () => {
    expect(imageCardState({ status: "running", url: "u" })).toEqual({ picture: false, spinner: "running", error: null });
    expect(imageCardState({ status: "done", url: "u" })).toEqual({ picture: true, spinner: null, error: null });
  });
});
