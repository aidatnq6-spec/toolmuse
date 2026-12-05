import { describe, it, expect } from "vitest";
import { mkdtemp, mkdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanSkills } from "@/runner/scan";

describe("scanSkills", () => {
  it("lists skills with a concept.json or SKILL.md, sorted by order", async () => {
    const dir = await mkdtemp(join(tmpdir(), "skills-"));
    await mkdir(join(dir, "video-ai-animation-dang-02"));
    await writeFile(join(dir, "video-ai-animation-dang-02", "SKILL.md"), "---\nname: video-ai-animation-dang-02\ndescription: Stickman\n---\n");
    await mkdir(join(dir, "concept-02-lam-phat-long"));
    await writeFile(
      join(dir, "concept-02-lam-phat-long", "concept.json"),
      JSON.stringify({ id: "concept-02-lam-phat-long", order: 20, name: "Concept 02", starter_prompt: "/concept-02-lam-phat-long từ thư mục:", badge: "Standalone GPU" }),
    );
    await mkdir(join(dir, "empty"));
    await writeFile(join(dir, "loose-file.md"), "not a skill");
    const list = await scanSkills(dir);
    expect(list.map((t) => t.id)).toEqual(["concept-02-lam-phat-long", "video-ai-animation-dang-02"]);
  });

  it("follows linked skill folders (symlinks and junctions)", async () => {
    const real = await mkdtemp(join(tmpdir(), "real-skill-"));
    await writeFile(join(real, "SKILL.md"), "---\nname: concept-10\ndescription: BĐS\n---\n");
    const dir = await mkdtemp(join(tmpdir(), "skills-"));
    await symlink(real, join(dir, "concept-10"), "junction");
    expect((await scanSkills(dir)).map((t) => t.id)).toEqual(["concept-10"]);
  });

  it("answers an empty list for a missing folder", async () => {
    expect(await scanSkills(join(tmpdir(), "khong-co-thu-muc-nay-123"))).toEqual([]);
  });
});
