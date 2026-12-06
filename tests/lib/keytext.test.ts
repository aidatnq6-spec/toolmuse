import { describe, it, expect, vi } from "vitest";
import { pickKeytexts, ruleKeytext, validKeytexts } from "@/lib/media/keytext";

const aiReturning = (text: string | Error) =>
  ({
    models: {
      generateContent: vi.fn(async () => {
        if (text instanceof Error) throw text;
        return { text };
      }),
    },
  }) as never;

describe("validKeytexts", () => {
  it("keeps only phrases found in the line, in the line's spelling", () => {
    expect(validKeytexts("Hôm nay GIẢM GIÁ 50% nha", ["giảm giá 50%", "miễn phí", "nha"])).toEqual(["GIẢM GIÁ 50%", "nha"]);
  });

  it("drops long phrases and keeps at most two", () => {
    expect(validKeytexts("a b c d e f", ["a b c d", "a", "b", "c"])).toEqual(["a", "b"]);
  });

  it("only matches whole words", () => {
    expect(validKeytexts("Cảm giác mát lạnh", ["giá", "mát lạnh"])).toEqual(["mát lạnh"]);
  });

  it("drops duplicates and empty strings", () => {
    expect(validKeytexts("Giá 99k thôi", ["99k", "99K", " "])).toEqual(["99k"]);
  });
});

describe("ruleKeytext", () => {
  it("prefers a number or price", () => expect(ruleKeytext("Chỉ còn 99k hôm nay thôi")).toEqual(["99k"]));
  it("falls back to the longest word of 4+ letters", () => expect(ruleKeytext("Đẹp tuyệt vời luôn")).toEqual(["tuyệt"]));
  it("never cuts a unit off a number", () => {
    expect(ruleKeytext("Túi gạo 5kg ngon lắm")).toEqual(["5kg"]);
    expect(ruleKeytext("Chỉ 1,5 triệu thôi")).toEqual(["1,5 triệu"]);
  });
  it("returns nothing for empty dialogue", () => expect(ruleKeytext("")).toEqual([]));
  it("strips trailing punctuation from the word", () => expect(ruleKeytext("Mua liền nhé, siêu rẻ!")).toEqual(["liền"]));
});

describe("pickKeytexts", () => {
  it("uses Gemini's phrases after validation", async () => {
    const out = await pickKeytexts(aiReturning(JSON.stringify([["siêu nhẹ", "bịa"], []])), ["Áo siêu nhẹ mặc mát", ""]);
    expect(out).toEqual([["siêu nhẹ"], []]);
  });

  it("falls back to rules on bad JSON, errors, or no client", async () => {
    const d = ["Giảm 30% hôm nay"];
    expect(await pickKeytexts(aiReturning("not json"), d)).toEqual([["30%"]]);
    expect(await pickKeytexts(aiReturning(Object.assign(new Error("x"), { status: 500 })), d)).toEqual([["30%"]]);
    expect(await pickKeytexts(null, d)).toEqual([["30%"]]);
  });

  it("fills a scene Gemini left empty with the rule pick", async () => {
    expect(await pickKeytexts(aiReturning(JSON.stringify([[]])), ["Chỉ 199k"])).toEqual([["199k"]]);
  });

  it("does not call Gemini when no scene has dialogue", async () => {
    const ai = aiReturning("[]") as unknown as { models: { generateContent: ReturnType<typeof vi.fn> } };
    expect(await pickKeytexts(ai as never, ["", " "])).toEqual([[], []]);
    expect(ai.models.generateContent).not.toHaveBeenCalled();
  });
});
