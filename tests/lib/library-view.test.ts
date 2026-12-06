import { describe, it, expect } from "vitest";
import { filterTemplates, filterCounts, showSlug, versionLabel } from "@/lib/library/view";

const row = (input: "footage" | "script", enabled = true) => ({ input, enabled });

describe("versionLabel", () => {
  it("reads an upload stamp as a Vietnamese date and time", () => {
    expect(versionLabel("20261205-2240")).toBe("05/12/2026 22:40");
  });
  it("prefixes a semantic version with v and leaves other names alone", () => {
    expect(versionLabel("1.6.0")).toBe("v1.6.0");
    expect(versionLabel("beta")).toBe("beta");
  });
});

describe("showSlug", () => {
  it("hides the slug when it only repeats the name", () => {
    expect(showSlug("bai-giang-abm", "bai-giang-abm")).toBe(false);
    expect(showSlug("Concept 01 · Trần Đức 9:16", "concept-01-tran-duc")).toBe(true);
  });
});

describe("filters", () => {
  const rows = [row("footage"), row("footage", false), row("script")];
  it("counts each filter", () => {
    expect(filterCounts(rows)).toEqual({ all: 3, footage: 2, script: 1, off: 1 });
  });
  it("keeps only the matching templates", () => {
    expect(filterTemplates(rows, "footage")).toHaveLength(2);
    expect(filterTemplates(rows, "script")).toHaveLength(1);
    expect(filterTemplates(rows, "off")).toEqual([rows[1]]);
    expect(filterTemplates(rows, "all")).toBe(rows);
  });
});
