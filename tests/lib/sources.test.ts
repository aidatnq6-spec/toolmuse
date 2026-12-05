import { describe, it, expect } from "vitest";
import { projectSource, sourceFromParam, sourceHref } from "@/lib/project/sources";

describe("video sources", () => {
  it("round-trips each source through its link", () => {
    for (const s of ["idea", "article", "reference", "blank"] as const) {
      const url = new URL(sourceHref(s), "http://x");
      expect(url.pathname).toBe("/tao-video");
      expect(sourceFromParam(url.searchParams.get("nguon"))).toBe(s);
    }
  });

  it("falls back to idea", () => {
    expect(sourceFromParam(null)).toBe("idea");
    expect(sourceFromParam("la")).toBe("idea");
  });

  it("tells where a project started from its config", () => {
    expect(projectSource({ idea: "x", article: "bài" }, false)).toBe("article");
    expect(projectSource({ idea: "x", articleUrl: "https://a.vn" }, false)).toBe("article");
    expect(projectSource({ idea: "x", referenceUrl: "https://youtu.be/a" }, false)).toBe("reference");
    expect(projectSource({ idea: "x" }, true)).toBe("reference");
    expect(projectSource({ idea: "mèo đi dạo" }, false)).toBe("idea");
    expect(projectSource({ idea: "  " }, false)).toBe("blank");
    expect(projectSource({}, false)).toBe("blank");
    expect(projectSource(null, false)).toBe("blank");
  });
});

describe("Mẫu dựng source", () => {
  it("has its own link and wins for build projects", () => {
    expect(sourceFromParam("mau-dung")).toBe("template");
    expect(sourceHref("template")).toBe("/tao-video?nguon=mau-dung");
    expect(projectSource({ idea: "x" }, false, true)).toBe("template");
  });
});
