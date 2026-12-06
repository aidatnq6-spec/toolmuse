import type { Platform } from "@/lib/publish/uploadpost";

const TITLE_MAX = 100;
const TIKTOK_MAX = 2200;

/** `["#a", "b", "a"]` → `"#a #b"`: one leading # each, no blanks, no repeats. */
export function hashtagLine(tags: string[]): string {
  const clean = tags.map((t) => t.trim().replace(/^#+/, "").trim()).filter(Boolean);
  return [...new Set(clean)].map((t) => `#${t}`).join(" ");
}

/** First caption line with its #hashtags removed, else the project title; at most 100 characters (YouTube's limit). */
function titleOf(caption: string | null, projectTitle: string): string {
  const line = (caption ?? "")
    .split("\n")
    .map((l) => l.replace(/#[^\s#]+/g, "").replace(/\s+/g, " ").trim())
    .find(Boolean);
  return (line || projectTitle.trim()).slice(0, TITLE_MAX);
}

export type PostText = {
  caption: string | null;
  hashtags: string[];
  projectTitle: string;
  facebookPageId?: string | null;
  /** TikTok refused a public post: send it as private instead. */
  tiktokPrivate?: boolean;
};

/** Upload-Post form fields for one platform. */
export function postFields(platform: Platform, input: PostText): Record<string, string> {
  const description = [input.caption?.trim() ?? "", hashtagLine(input.hashtags)].filter(Boolean).join("\n\n");
  switch (platform) {
    case "youtube":
      return { title: titleOf(input.caption, input.projectTitle), description, privacyStatus: "public" };
    case "tiktok":
      return {
        title: description.slice(0, TIKTOK_MAX),
        description,
        privacy_level: input.tiktokPrivate ? "SELF_ONLY" : "PUBLIC_TO_EVERYONE",
        is_aigc: "true",
      };
    case "facebook":
      return {
        title: titleOf(input.caption, input.projectTitle),
        description,
        facebook_media_type: "REELS",
        ...(input.facebookPageId ? { facebook_page_id: input.facebookPageId } : {}),
      };
  }
}
