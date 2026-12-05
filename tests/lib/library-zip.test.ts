import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { putObject } from "@/lib/storage";
import { inspectSkillZip } from "@/lib/library/zip";
import { startFakeS3 } from "../helpers/s3";
import { claimFileCount, conceptJson, lieAboutSize, makeUnsafeZip, makeZip, skillMd } from "../helpers/zip";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(() => stop());

let n = 0;
async function check(files: Record<string, string | Buffer> | Buffer) {
  const body = Buffer.isBuffer(files) ? files : await makeZip(files);
  const key = `lib/test/${++n}.zip`;
  await putObject(key, body, "application/zip");
  return inspectSkillZip(key, body.length);
}

describe("inspectSkillZip", () => {
  it("reads concept.json and SKILL.md at the root", async () => {
    const r = await check({ "concept.json": conceptJson(), "SKILL.md": skillMd(), "scripts/a.py": "print(1)" });
    expect(r).toMatchObject({ ok: true, rootDir: "", files: 3, requirements: ["Card NVIDIA", "Python 3.11 + numpy, opencv-python"] });
    if (r.ok) expect(r.info).toMatchObject({ id: "concept-02-lam-phat-long", version: "1.6.0", input: "footage" });
  });

  it("accepts the skill inside one top folder", async () => {
    const r = await check({ "concept-02/SKILL.md": skillMd(), "concept-02/concept.json": conceptJson(), "concept-02/references/a.md": "x" });
    expect(r).toMatchObject({ ok: true, rootDir: "concept-02" });
  });

  it("refuses unsafe paths, a missing or doubled SKILL.md, too many files, junk and bad info", async () => {
    expect(await check(await makeUnsafeZip({ "SKILL.md": skillMd(), "qq/evil": "x" }, [["qq/evil", "../evil"]]))).toEqual({ ok: false, error: "Zip có đường dẫn không an toàn: ../evil" });
    expect(await check(await makeUnsafeZip({ "SKILL.md": skillMd(), "qetc/x": "x" }, [["qetc/x", "/etc/x"]]))).toMatchObject({ ok: false, error: "Zip có đường dẫn không an toàn: /etc/x" });
    expect(await check(await makeUnsafeZip({ "SKILL.md": skillMd(), "Cq/x": "x" }, [["Cq/x", "C:/x"]]))).toMatchObject({ ok: false });
    expect(await check({ "a/SKILL.md": skillMd("a"), "b/SKILL.md": skillMd("b") })).toEqual({ ok: false, error: "Zip có nhiều hơn một SKILL.md ở các thư mục khác nhau" });
    expect(await check({ "README.md": "x" })).toEqual({ ok: false, error: "Không thấy SKILL.md trong zip" });
    const many: Record<string, string> = { "SKILL.md": skillMd() };
    for (let i = 0; i < 2000; i++) many[`f/${i}.txt`] = "";
    expect(await check(many)).toEqual({ ok: false, error: "Zip có quá 2.000 file" });
    expect(await check(Buffer.from("not a zip at all"))).toEqual({ ok: false, error: "Không đọc được file zip" });
    expect(await check({ "SKILL.md": skillMd(), "concept.json": conceptJson({ badge: "x".repeat(101) }) })).toEqual({ ok: false, error: "Thông tin mẫu không hợp lệ hoặc quá dài" });
  });

  it("never inflates more of SKILL.md than the limit, whatever size the zip claims (zip bomb)", async () => {
    const bomb = await makeZip({ "SKILL.md": skillMd() + "a".repeat(2 * 1024 * 1024) });
    const r = await check(lieAboutSize(bomb, "SKILL.md", 100));
    expect(r).toEqual({ ok: false, error: "Thông tin mẫu không hợp lệ hoặc quá dài" });
  });

  it("refuses a zip claiming too many files before reading its index", async () => {
    const zip = await makeZip({ "SKILL.md": skillMd() });
    expect(await check(claimFileCount(zip, 60000))).toEqual({ ok: false, error: "Zip có quá 2.000 file" });
  });

  it("refuses a zip over 200 MB from its size alone", async () => {
    const body = await makeZip({ "SKILL.md": skillMd() });
    await putObject("lib/test/big.zip", body, "application/zip");
    expect(await inspectSkillZip("lib/test/big.zip", 200 * 1024 * 1024 + 1)).toEqual({ ok: false, error: "Zip quá 200 MB" });
  });
});
