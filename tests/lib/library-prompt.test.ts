import { describe, it, expect } from "vitest";
import { starterForCache } from "@/lib/library/prompt";

describe("starterForCache", () => {
  it("drops the leading slash command and points at the cached SKILL.md", () => {
    const p = starterForCache("/concept-02-lam-phat-long Dựng video từ đường dẫn thư mục:", "C:/x/concept-02/1.6.0");
    expect(p.startsWith("/")).toBe(false);
    expect(p).toContain("C:/x/concept-02/1.6.0/SKILL.md");
    expect(p).toContain("~/.claude/skills");
    expect(p).toContain("Dựng video từ đường dẫn thư mục:");
    expect(p).not.toContain("/concept-02-lam-phat-long Dựng");
  });

  it("keeps a starter without a slash command", () => {
    expect(starterForCache("Viết kịch bản rồi dựng:", "D:/c")).toContain("Viết kịch bản rồi dựng:");
  });
});
