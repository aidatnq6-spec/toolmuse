import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { sortTemplates, templateFromSkill, type TemplateInfo } from "@/lib/build/catalog";

const read = (path: string) => readFile(path, "utf8").catch(() => undefined);

/** Every skill folder under `skillsDir` that offers a template. A missing folder is an empty list. */
export async function scanSkills(skillsDir: string): Promise<TemplateInfo[]> {
  const entries = await readdir(skillsDir, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(
    entries
      .map(async (e) => {
        // Skills are often linked folders (symlinks / junctions): follow the link.
        const isDir = e.isDirectory() || (e.isSymbolicLink() && (await stat(join(skillsDir, e.name)).then((s) => s.isDirectory(), () => false)));
        return isDir ? templateFromSkill(e.name, { conceptJson: await read(join(skillsDir, e.name, "concept.json")), skillMd: await read(join(skillsDir, e.name, "SKILL.md")) }) : null;
      }),
  );
  return sortTemplates(found.filter((t): t is TemplateInfo => t !== null));
}
