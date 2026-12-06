import { describe, it, expect } from "vitest";
import { navActive, resultTab, resultHref } from "@/lib/results";

describe("resultTab", () => {
  it("opens Video by default and Ảnh with ?loai=anh", () => {
    expect(resultTab(undefined)).toBe("video");
    expect(resultTab("anh")).toBe("anh");
    expect(resultTab("lung-tung")).toBe("video");
    expect(resultTab(["anh", "video"])).toBe("anh");
  });
  it("links to each tab", () => {
    expect(resultHref("video")).toBe("/ket-qua");
    expect(resultHref("anh")).toBe("/ket-qua?loai=anh");
  });
});

describe("navActive", () => {
  it("lights Kết quả on the results page and on one image set", () => {
    expect(navActive("/ket-qua", "/ket-qua")).toBe(true);
    expect(navActive("/ket-qua", "/anh/abc")).toBe(true);
    expect(navActive("/ket-qua", "/du-an/abc")).toBe(false);
  });
  it("matches other items by their own path", () => {
    expect(navActive("/du-an", "/du-an/abc")).toBe(true);
    expect(navActive("/tao-anh", "/tao-video")).toBe(false);
  });
});
