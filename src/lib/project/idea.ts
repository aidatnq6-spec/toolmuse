import type { ProjectConfig } from "@/lib/project/options";
import { IDEA_TEMPLATE_ID } from "@/lib/project/product";

const MAX_TITLE = 60;
const MIN_WORD_CUT = 30;

/** Project title from the idea: first line, spaces collapsed, cut at a word boundary to 60 chars plus "…". */
export function ideaTitle(idea: string): string {
  const line = (idea.trim().split("\n")[0] ?? "").replace(/\s+/g, " ").trim();
  if (line.length <= MAX_TITLE) return line;
  const space = line.slice(0, MAX_TITLE + 1).lastIndexOf(" ");
  // A word boundary too early would leave a title like "a…"; then cut mid-word at 60 instead.
  return `${space >= MIN_WORD_CUT ? line.slice(0, space).trimEnd() : line.slice(0, MAX_TITLE)}…`;
}

export type IdeaInput = {
  idea: string;
  sceneCount: number;
  aspectRatio: "9:16" | "16:9";
  dialogue: boolean;
  article?: string;
  articleUrl?: string;
  referenceUrl?: string;
};

/** Title of a project whose article has not been read yet; the script job replaces it with the real headline. */
export const articleLinkTitle = (url: string) => `Bài viết từ ${new URL(url).hostname.replace(/^www\./, "")}`;

export const projectTitle = (i: IdeaInput): string =>
  i.idea ? ideaTitle(i.idea) : i.article ? ideaTitle(i.article) : i.articleUrl ? articleLinkTitle(i.articleUrl) : "Video mới";

const ideaText = (i: IdeaInput): string =>
  i.idea.trim() || (i.article ? `Tóm tắt bài viết: ${ideaTitle(i.article)}` : "Tóm tắt bài viết thành video ngắn dễ hiểu");

/** A complete config for a project started from one sentence: idea template, no product, calm vlog look. */
export const ideaConfig = (input: IdeaInput): ProjectConfig => ({
  templateId: IDEA_TEMPLATE_ID,
  faceMode: "lo_mat",
  visualStyle: "Vlog thực tế",
  mood: "Tự nhiên, điềm đạm",
  idea: ideaText(input),
  productName: "",
  dialogue: input.dialogue,
  region: "nam",
  voice: "nu",
  voicePreset: "nam-nu-chuan",
  speechRate: 1,
  // An article reads best as a voice-over; a person on camera reciting it looks stiff.
  speechMode: input.article || input.articleUrl ? "long_tieng" : "tu_nhien",
  hook: "auto",
  aspectRatio: input.aspectRatio,
  videoProvider: "google",
  autoRetry: 0,
  sceneCount: input.sceneCount,
  ...(input.article ? { article: input.article } : {}),
  ...(input.articleUrl ? { articleUrl: input.articleUrl } : {}),
  ...(input.referenceUrl ? { referenceUrl: input.referenceUrl } : {}),
});
