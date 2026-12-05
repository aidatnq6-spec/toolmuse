import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { sortTemplates, templateFromSkill, TemplateInfoSchema, type TemplateInfo } from "@/lib/build/catalog";

/** Muse accepts at most this many templates in one heartbeat. */
const MAX_TEMPLATES = 200;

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
  // One skill Muse would refuse must not make the whole heartbeat fail: leave it out.
  const valid = found.filter((t): t is TemplateInfo => {
    if (t === null) return false;
    if (TemplateInfoSchema.safeParse(t).success) return true;
    console.error(`[runner] bỏ qua skill "${t.id.slice(0, 100)}": thông tin trong concept.json / SKILL.md quá dài hoặc thiếu`);
    return false;
  });
  return sortTemplates(valid).slice(0, MAX_TEMPLATES);
}
