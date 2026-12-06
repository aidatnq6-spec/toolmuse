import { describe, it, expect } from "vitest";
import { hashtagLine, postFields } from "@/lib/publish/content";

describe("hashtagLine", () => {
  it("adds one # to each tag, drops blanks and repeats", () => {
    expect(hashtagLine(["#a", "b", "a", " ", "##c "])).toBe("#a #b #c");
    expect(hashtagLine([])).toBe("");
  });
});

describe("postFields", () => {
  const base = { caption: "Dòng đầu #x\nDòng hai", hashtags: ["x"], projectTitle: "P" };

  it("youtube: title from the first caption line without hashtags, public", () => {
    expect(postFields("youtube", base)).toEqual({
      title: "Dòng đầu",
      description: "Dòng đầu #x\nDòng hai\n\n#x",
      privacyStatus: "public",
    });
  });

  it("falls back to the project title when there is no caption", () => {
    expect(postFields("youtube", { ...base, caption: null })).toMatchObject({ title: "P", description: "#x" });
    expect(postFields("youtube", { ...base, caption: "#chỉ #hashtag" })).toMatchObject({ title: "P" });
  });

  it("cuts the title to 100 characters", () => {
    expect(postFields("youtube", { ...base, caption: "a".repeat(150) }).title).toHaveLength(100);
  });

  it("tiktok: caption with hashtags, public, labelled as AI content", () => {
    expect(postFields("tiktok", base)).toEqual({
      title: "Dòng đầu #x\nDòng hai\n\n#x",
      description: "Dòng đầu #x\nDòng hai\n\n#x",
      privacy_level: "PUBLIC_TO_EVERYONE",
      is_aigc: "true",
    });
    expect(postFields("tiktok", { ...base, caption: "a".repeat(3000) }).title).toHaveLength(2200);
  });

  it("tiktok: private when asked", () => {
    expect(postFields("tiktok", { ...base, tiktokPrivate: true }).privacy_level).toBe("SELF_ONLY");
  });

  it("facebook: reels, page id only when set", () => {
    expect(postFields("facebook", { ...base, facebookPageId: null })).toEqual({
      title: "Dòng đầu",
      description: "Dòng đầu #x\nDòng hai\n\n#x",
      facebook_media_type: "REELS",
    });
    expect(postFields("facebook", { ...base, facebookPageId: "123" }).facebook_page_id).toBe("123");
  });
});
