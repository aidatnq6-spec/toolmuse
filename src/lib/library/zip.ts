import { Open } from "unzipper";
import { templateFromSkill, TemplateInfoSchema, type TemplateInfo } from "@/lib/build/catalog";
import { objectStream } from "@/lib/storage";

export const ZIP_MAX_BYTES = 200 * 1024 * 1024;
export const ZIP_MAX_FILES = 2000;
const REQ_MAX = 20;
const REQ_CHARS = 200;
/** concept.json / SKILL.md bigger than this are not template info. */
const INFO_MAX_BYTES = 256 * 1024;

export type ZipCheck =
  | { ok: true; info: TemplateInfo; requirements: string[]; rootDir: string; files: number }
  | { ok: false; error: string };

const fail = (error: string): ZipCheck => ({ ok: false, error });

const unsafe = (path: string) => {
  const p = path.replaceAll("\\", "/");
  return p.startsWith("/") || /^[A-Za-z]:/.test(p) || p.split("/").includes("..");
};

const requirementsOf = (conceptJson: string | undefined): string[] => {
  try {
    const r = conceptJson ? (JSON.parse(conceptJson) as { requirements?: unknown }).requirements : undefined;
    return Array.isArray(r) ? r.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, REQ_CHARS)).slice(0, REQ_MAX) : [];
  } catch {
    return [];
  }
};

/**
 * Checks a skill zip already in storage, reading only its index and two small files (ranged reads, no unpacking):
 * size and file count, unsafe paths, where SKILL.md is, and the template info.
 */
export async function inspectSkillZip(key: string, size: number): Promise<ZipCheck> {
  if (size > ZIP_MAX_BYTES) return fail("Zip quá 200 MB");
  let dir: Awaited<ReturnType<typeof Open.custom>>;
  try {
    dir = await Open.custom({ size: async () => size, stream: (offset: number, length?: number) => objectStream(key, offset, length) });
  } catch {
    return fail("Không đọc được file zip");
  }
  const entries = dir.files.filter((f) => f.type === "File");
  if (entries.length > ZIP_MAX_FILES) return fail("Zip có quá 2.000 file");
  const bad = dir.files.find((f) => unsafe(f.path));
  if (bad) return fail(`Zip có đường dẫn không an toàn: ${bad.path}`);

  const skills = entries.filter((f) => f.path.replaceAll("\\", "/").split("/").pop() === "SKILL.md");
  if (!skills.length) return fail("Không thấy SKILL.md trong zip");
  const depth = (p: string) => p.replaceAll("\\", "/").split("/").length;
  const shallowest = Math.min(...skills.map((f) => depth(f.path)));
  const top = skills.filter((f) => depth(f.path) === shallowest);
  if (top.length > 1) return fail("Zip có nhiều hơn một SKILL.md ở các thư mục khác nhau");
  const rootDir = top[0].path.replaceAll("\\", "/").split("/").slice(0, -1).join("/");

  const read = async (name: string) => {
    const path = rootDir ? `${rootDir}/${name}` : name;
    const f = entries.find((e) => e.path.replaceAll("\\", "/") === path);
    if (!f || f.uncompressedSize > INFO_MAX_BYTES) return undefined;
    return (await f.buffer()).toString("utf8");
  };
  let conceptJson: string | undefined;
  let skillMd: string | undefined;
  try {
    [conceptJson, skillMd] = [await read("concept.json"), await read("SKILL.md")];
  } catch {
    return fail("Không đọc được file zip");
  }
  const info = templateFromSkill(rootDir.split("/").pop() || "skill", { conceptJson, skillMd });
  if (!info || !TemplateInfoSchema.safeParse(info).success) return fail("Thông tin mẫu không hợp lệ hoặc quá dài");
  return { ok: true, info, requirements: requirementsOf(conceptJson), rootDir, files: entries.length };
}
