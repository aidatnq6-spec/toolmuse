import { ZipFile } from "yazl";

/** A zip in memory with the given files. */
export function makeZip(files: Record<string, string | Buffer>): Promise<Buffer> {
  const zip = new ZipFile();
  for (const [name, body] of Object.entries(files)) zip.addBuffer(Buffer.isBuffer(body) ? body : Buffer.from(body), name, { forceDosTimestamp: true } as never);
  zip.end();
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    zip.outputStream.on("data", (c: Buffer) => chunks.push(c)).on("end", () => resolve(Buffer.concat(chunks))).on("error", reject);
  });
}

export const conceptJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: "concept-02-lam-phat-long",
    name: "Concept 02 · Lâm Phát Long",
    subtitle: "Chữ 3 tầng né mặt",
    badge: "Standalone GPU",
    version: "1.6.0",
    order: 20,
    starter_prompt: "/concept-02-lam-phat-long Dựng video BĐS từ đường dẫn thư mục:",
    requirements: ["Card NVIDIA", "Python 3.11 + numpy, opencv-python"],
    ...over,
  });
export const skillMd = (name = "concept-02-lam-phat-long") => `---\nname: ${name}\ndescription: Mẫu thử\n---\n# ${name}\n`;

/**
 * A zip whose entry names include unsafe ones yazl refuses to write: each `[placeholder, real]` pair must have the
 * same byte length; the placeholder is written, then patched to the real name in the local and central headers.
 */
export async function makeUnsafeZip(files: Record<string, string>, renames: [string, string][]): Promise<Buffer> {
  const zip = await makeZip(files);
  for (const [from, to] of renames) {
    const a = Buffer.from(from);
    const b = Buffer.from(to);
    if (a.length !== b.length) throw new Error("same length only");
    for (let i = zip.indexOf(a); i !== -1; i = zip.indexOf(a, i + 1)) b.copy(zip, i);
  }
  return zip;
}

/** Rewrites the central-directory "uncompressed size" of `name` to `size`: a zip that lies about how big a file is. */
export function lieAboutSize(zip: Buffer, name: string, size: number): Buffer {
  const out = Buffer.from(zip);
  for (let i = out.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); i !== -1; i = out.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), i + 4)) {
    const len = out.readUInt16LE(i + 28);
    if (out.subarray(i + 46, i + 46 + len).toString() === name) out.writeUInt32LE(size, i + 24);
  }
  return out;
}

/** Rewrites the end-of-central-directory record count: a zip claiming `count` files. */
export function claimFileCount(zip: Buffer, count: number): Buffer {
  const out = Buffer.from(zip);
  const i = out.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  out.writeUInt16LE(count, i + 8);
  out.writeUInt16LE(count, i + 10);
  return out;
}
