import { describe, it, expect } from "vitest";
import { countSyllables, overBudget, speechBudget } from "@/lib/project/speech";

describe("countSyllables", () => {
  it("counts one syllable per Vietnamese word", () => {
    expect(countSyllables("Bấm giỏ hàng rinh dê nỉ về liền nha!")).toBe(9);
  });
  it("ignores punctuation-only tokens and extra spaces", () => {
    expect(countSyllables("  Ơ kìa  …  đẹp quá – 100%  ")).toBe(5);
  });
  it("is zero for empty text", () => {
    expect(countSyllables("")).toBe(0);
  });
});

describe("speechBudget", () => {
  it("fills 85% of the clip at 3.5 syllables a second", () => {
    expect(speechBudget(8, 1)).toBe(24);
    expect(speechBudget(8, 1.2)).toBe(29);
  });
  it("flags lines over the budget", () => {
    expect(overBudget("một hai ba", 3)).toBe(false);
    expect(overBudget("một hai ba bốn", 3)).toBe(true);
  });
});
