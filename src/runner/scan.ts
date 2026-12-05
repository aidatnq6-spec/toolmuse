import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { sortTemplates, templateFromSkill, type TemplateInfo } from "@/lib/build/catalog";

const read = (path: string) => readFile(path, "utf8").catch(() => undefined);

/** Every skill folder under `skillsDir` that offers a template. A missing folder is an empty list. */
export async function scanSkills(skillsDir: string): Promise<TemplateInfo[]> {
  const entries = await readdir(skillsDir, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(
    entries
      .filter((e) => e.isDirectory())
      .map(async (e) => templateFromSkill(e.name, { conceptJson: await read(join(skillsDir, e.name, "concept.json")), skillMd: await read(join(skillsDir, e.name, "SKILL.md")) })),
  );
  return sortTemplates(found.filter((t): t is TemplateInfo => t !== null));
}
