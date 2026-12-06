import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { putObject, deleteObject, brandKey } from "@/lib/storage";
import { createKit } from "@/lib/brand/kits";
import { loadBrandLook } from "@/lib/brand/look";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(async () => stop());
beforeEach(resetDb);

const valid = {
  name: "Thương hiệu A",
  primary: "#112233",
  accent: "#f9b800",
  text: "#ffffff",
  headingFont: "bundled:montserrat",
  bodyFont: "bundled:be-vietnam-pro",
};

let n = 0;
const mkUser = () => db.user.create({ data: { email: `l${++n}@b.vn`, passwordHash: "x" } });
const mkDir = () => mkdtempSync(join(tmpdir(), "brand-look-"));
const ttf = () => readFileSync(join(process.cwd(), "assets/fonts/Lexend-Regular.ttf"));

async function uploadedFont(userId: string) {
  const id = `f${++n}`;
  const storageKey = brandKey(userId, `fonts/${id}.ttf`);
  await putObject(storageKey, ttf(), "font/ttf");
  return db.brandFont.create({ data: { id, userId, family: "Lexend Mine", storageKey, fileName: "Mine.ttf" } });
}

describe("loadBrandLook", () => {
  it("returns null without a kit or for someone else's kit", async () => {
    const u = await mkUser();
    const other = await mkUser();
    const kit = await createKit(other.id, valid);
    expect(await loadBrandLook(null, u.id, mkDir())).toBeNull();
    expect(await loadBrandLook(kit.id, u.id, mkDir())).toBeNull();
  });

  it("copies bundled fonts and returns families and colours", async () => {
    const u = await mkUser();
    const kit = await createKit(u.id, valid);
    const dir = mkDir();
    const look = await loadBrandLook(kit.id, u.id, dir);
    expect(look).toMatchObject({
      kitName: "Thương hiệu A",
      accent: "#F9B800",
      heading: { family: "Montserrat", drawFile: "Montserrat-Bold.ttf" },
      body: { family: "Be Vietnam Pro" },
      logo: null,
    });
    expect(existsSync(join(dir, "Montserrat-Bold.ttf"))).toBe(true);
    expect(existsSync(join(dir, "Montserrat-Regular.ttf"))).toBe(true);
  });

  it("downloads an uploaded font", async () => {
    const u = await mkUser();
    const font = await uploadedFont(u.id);
    const kit = await createKit(u.id, { ...valid, bodyFont: `upload:${font.id}` });
    const dir = mkDir();
    const look = await loadBrandLook(kit.id, u.id, dir);
    expect(look!.body.family).toBe("Lexend Mine");
    expect(look!.body.drawFile).toBe(`${font.id}.ttf`);
    expect(readdirSync(dir)).toContain(`${font.id}.ttf`);
  });

  it("falls back to Be Vietnam Pro when an uploaded font object is gone", async () => {
    const u = await mkUser();
    const font = await uploadedFont(u.id);
    const kit = await createKit(u.id, { ...valid, bodyFont: `upload:${font.id}` });
    await deleteObject(font.storageKey);
    const dir = mkDir();
    const look = await loadBrandLook(kit.id, u.id, dir);
    expect(look!.body.family).toBe("Be Vietnam Pro");
    expect(existsSync(join(dir, look!.body.drawFile))).toBe(true);
  });

  it("returns the logo, or null when the logo object is gone", async () => {
    const u = await mkUser();
    const kit = await createKit(u.id, valid);
    const logoKey = brandKey(u.id, "logo.png");
    await putObject(logoKey, Buffer.from("png"), "image/png");
    await db.brandKit.update({ where: { id: kit.id }, data: { logoKey } });
    expect((await loadBrandLook(kit.id, u.id, mkDir()))!.logo?.toString()).toBe("png");
    await deleteObject(logoKey);
    expect((await loadBrandLook(kit.id, u.id, mkDir()))!.logo).toBeNull();
  });
});
