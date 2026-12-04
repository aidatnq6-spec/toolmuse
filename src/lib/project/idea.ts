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

export type IdeaInput = { idea: string; sceneCount: number; aspectRatio: "9:16" | "16:9"; dialogue: boolean };

/** A complete config for a project started from one sentence: idea template, no product, calm vlog look. */
export const ideaConfig = (input: IdeaInput): ProjectConfig => ({
  templateId: IDEA_TEMPLATE_ID,
  faceMode: "lo_mat",
  visualStyle: "Vlog thực tế",
  mood: "Tự nhiên, điềm đạm",
  idea: input.idea.trim(),
  productName: "",
  dialogue: input.dialogue,
  region: "nam",
  voice: "nu",
  voicePreset: "nam-nu-chuan",
  speechRate: 1,
  speechMode: "tu_nhien",
  hook: "auto",
  aspectRatio: input.aspectRatio,
  videoProvider: "google",
  autoRetry: 0,
  sceneCount: input.sceneCount,
});
