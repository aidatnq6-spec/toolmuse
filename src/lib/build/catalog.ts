import { z } from "zod";

/** A "Mẫu dựng": one Claude Code skill on the build machine, as the runner reports it. */
export const TemplateInfoSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  subtitle: z.string().max(500),
  badge: z.string().max(100),
  version: z.string().max(50),
  order: z.number(),
  starterPrompt: z.string().min(1).max(2000),
  /** "footage": works from a folder of raw takes on the build machine; "script": from a script or topic. */
  input: z.enum(["footage", "script"]),
  needsResolve: z.boolean(),
});
export type TemplateInfo = z.infer<typeof TemplateInfoSchema>;

const SUBTITLE_MAX = 140;
/** Skills without a concept.json go after the ones that set an order. */
const DEFAULT_ORDER = 1000;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function shorten(text: string): string {
  if (text.length <= SUBTITLE_MAX) return text;
  const cut = text.slice(0, SUBTITLE_MAX);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const inputOf = (starterPrompt: string): TemplateInfo["input"] => (/thư mục/i.test(starterPrompt) ? "footage" : "script");
const needsResolve = (badge: string) => /resolve/i.test(badge) && !/standalone/i.test(badge);

function frontmatter(skillMd: string): { name: string; description: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skillMd);
  if (!m) return null;
  const field = (key: string) => {
    const line = m[1].split(/\r?\n/).find((l) => l.startsWith(`${key}:`));
    return line ? line.slice(key.length + 1).trim().replace(/^(["'])([\s\S]*)\1$/, "$2") : "";
  };
  const name = field("name");
  return name ? { name, description: field("description") } : null;
}

function fromConcept(dirName: string, conceptJson: string): TemplateInfo | null | undefined {
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(conceptJson);
  } catch {
    return undefined; // broken: let SKILL.md speak
  }
  if (c.enabled === false) return null;
  const starterPrompt = str(c.starter_prompt) || `/${str(c.id) || dirName}`;
  const badge = str(c.badge);
  return {
    id: str(c.id) || dirName,
    name: str(c.name) || str(c.short_name) || dirName,
    subtitle: shorten(str(c.subtitle)),
    badge,
    version: str(c.version),
    order: typeof c.order === "number" ? c.order : DEFAULT_ORDER,
    starterPrompt,
    input: inputOf(starterPrompt),
    needsResolve: needsResolve(badge),
  };
}

/** The template a skill folder offers, or null when it should not be listed (disabled, or nothing readable). */
export function templateFromSkill(dirName: string, files: { conceptJson?: string; skillMd?: string }): TemplateInfo | null {
  if (files.conceptJson !== undefined) {
    const t = fromConcept(dirName, files.conceptJson);
    if (t !== undefined) return t;
  }
  const fm = files.skillMd ? frontmatter(files.skillMd) : null;
  if (!fm) return null;
  const starterPrompt = `/${fm.name}`;
  return {
    id: fm.name,
    name: fm.name,
    subtitle: shorten(fm.description),
    badge: "",
    version: "",
    order: DEFAULT_ORDER,
    starterPrompt,
    input: inputOf(starterPrompt),
    needsResolve: false,
  };
}

export const sortTemplates = (t: TemplateInfo[]) => [...t].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
