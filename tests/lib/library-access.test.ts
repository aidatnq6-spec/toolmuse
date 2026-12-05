import { describe, it, expect, beforeEach } from "vitest";
import { canUseLibrary } from "@/lib/library/access";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";

describe("canUseLibrary", () => {
  it("lets in admins and the listed emails, nobody else", () => {
    const raw = " thu@muse.vn , Khach@Muse.vn";
    expect(canUseLibrary({ email: "boss@muse.vn" }, raw)).toBe(true);
    expect(canUseLibrary({ email: "THU@muse.vn" }, raw)).toBe(true);
    expect(canUseLibrary({ email: "khach@muse.vn" }, raw)).toBe(true);
    expect(canUseLibrary({ email: "la@muse.vn" }, raw)).toBe(false);
    expect(canUseLibrary(null, raw)).toBe(false);
    expect(canUseLibrary({ email: "la@muse.vn" }, "")).toBe(false);
  });

  it("reads LIBRARY_EMAILS by default", () => {
    expect(canUseLibrary({ email: "thu@muse.vn" })).toBe(true);
  });
});

describe("library tables", () => {
  beforeEach(resetDb);
  it("store a shared template with a version, and are reset between tests", async () => {
    const t = await db.template.create({ data: { slug: "concept-02" } });
    const v = await db.templateVersion.create({
      data: { templateId: t.id, version: "1.6.0", key: "lib/shared/x/y.zip", sha256: "ab", size: 10, info: {}, requirements: ["Card NVIDIA"], rootDir: "" },
    });
    await db.template.update({ where: { id: t.id }, data: { currentVersionId: v.id } });
    expect(await db.templateVersion.count()).toBe(1);
    await resetDb();
    expect(await db.template.count()).toBe(0);
  });
});
