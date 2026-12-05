import { Open } from "unzipper";
import { templateFromSkill, TemplateInfoSchema, type TemplateInfo } from "@/lib/build/catalog";
import { objectStream, readRange } from "@/lib/storage";

export const ZIP_MAX_BYTES = 200 * 1024 * 1024;
export const ZIP_MAX_FILES = 2000;
const REQ_MAX = 20;
const REQ_CHARS = 200;
/** concept.json / SKILL.md bigger than this are not template info. */
const INFO_MAX_BYTES = 256 * 1024;
/** Index records read before trusting the zip: files plus their folders. */
const RECORDS_MAX = ZIP_MAX_FILES * 2;
const INDEX_MAX_BYTES = 8 * 1024 * 1024;
const TOO_BIG: unique symbol = Symbol("too big");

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

/** The stream's bytes, or null (and the stream stopped) once more than `max` arrive. */
function readCapped(stream: NodeJS.ReadableStream & { destroy?: () => void }, max: number): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    stream.on("data", (c: Buffer) => {
      total += c.length;
      if (total > max) {
        stream.removeAllListeners("data");
        stream.on("error", () => {});
        stream.destroy?.();
        resolve(null);
      } else chunks.push(c);
    });
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

/**
 * Checks a skill zip already in storage, reading only its index and two small files (ranged reads, no unpacking):
 * size and file count, unsafe paths, where SKILL.md is, and the template info.
 */
export async function inspectSkillZip(key: string, size: number): Promise<ZipCheck> {
  if (size > ZIP_MAX_BYTES) return fail("Zip quá 200 MB");
  // The zip's end record says how many index records there are; check it before the parser loads them all.
  const tail = await readRange(key, Math.max(0, size - 65557), size - 1).catch(() => null);
  const end = tail?.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])) ?? -1;
  if (!tail || end < 0 || end + 22 > tail.length) return fail("Không đọc được file zip");
  if (tail.readUInt16LE(end + 10) > RECORDS_MAX) return fail("Zip có quá 2.000 file");
  if (tail.readUInt32LE(end + 12) > INDEX_MAX_BYTES) return fail("Không đọc được file zip");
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

  const read = async (name: string): Promise<string | typeof TOO_BIG | undefined> => {
    const path = rootDir ? `${rootDir}/${name}` : name;
    const f = entries.find((e) => e.path.replaceAll("\\", "/") === path);
    if (!f) return undefined;
    // Sizes in the zip are the uploader's word: count the bytes actually inflated (zip bomb).
    if (f.uncompressedSize > INFO_MAX_BYTES || f.compressedSize > INFO_MAX_BYTES) return TOO_BIG;
    const body = await readCapped(f.stream(), INFO_MAX_BYTES);
    return body === null ? TOO_BIG : body.toString("utf8");
  };
  let conceptJson: string | typeof TOO_BIG | undefined;
  let skillMd: string | typeof TOO_BIG | undefined;
  try {
    conceptJson = await read("concept.json");
    skillMd = await read("SKILL.md");
  } catch {
    return fail("Không đọc được file zip");
  }
  if (conceptJson === TOO_BIG || skillMd === TOO_BIG) return fail("Thông tin mẫu không hợp lệ hoặc quá dài");
  const info = templateFromSkill(rootDir.split("/").pop() || "skill", { conceptJson, skillMd });
  if (!info || !TemplateInfoSchema.safeParse(info).success) return fail("Thông tin mẫu không hợp lệ hoặc quá dài");
  return { ok: true, info, requirements: requirementsOf(conceptJson), rootDir, files: entries.length };
}
