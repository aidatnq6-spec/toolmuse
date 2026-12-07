import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { putObject, brandKey } from "@/lib/storage";
import {
  KitInputSchema,
  createKit,
  deleteKit,
  hexToAss,
  hexToFfmpeg,
  resolveKitChoice,
  setDefaultKit,
  updateKit,
} from "@/lib/brand/kits";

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
const mkUser = () => db.user.create({ data: { email: `k${++n}@b.vn`, passwordHash: "x" } });

describe("brand kits", () => {
  it("makes the first kit default and enforces 10 kits", async () => {
    const u = await mkUser();
    const first = await createKit(u.id, { ...valid, name: "k0" });
    expect(first.isDefault).toBe(true);
    expect(first.accent).toBe("#F9B800");
    for (let i = 1; i < 10; i++) await createKit(u.id, { ...valid, name: `k${i}` });
    await expect(createKit(u.id, { ...valid, name: "k10" })).rejects.toThrow("Tối đa 10 thương hiệu");
    expect(await db.brandKit.count({ where: { userId: u.id, isDefault: true } })).toBe(1);
  });

  it("rejects duplicate names", async () => {
    const u = await mkUser();
    await createKit(u.id, valid);
    await expect(createKit(u.id, valid)).rejects.toThrow("Tên thương hiệu đã có");
  });

  it("keeps one default: setDefaultKit moves the star", async () => {
    const u = await mkUser();
    const a = await createKit(u.id, { ...valid, name: "a" });
    const b = await createKit(u.id, { ...valid, name: "b" });
    expect(b.isDefault).toBe(false);
    await setDefaultKit(u.id, b.id);
    expect((await db.brandKit.findUniqueOrThrow({ where: { id: a.id } })).isDefault).toBe(false);
    expect((await db.brandKit.findUniqueOrThrow({ where: { id: b.id } })).isDefault).toBe(true);
  });

  it("promotes the oldest remaining kit when the default is deleted", async () => {
    const u = await mkUser();
    const a = await createKit(u.id, { ...valid, name: "a" });
    const b = await createKit(u.id, { ...valid, name: "b" });
    await createKit(u.id, { ...valid, name: "c" });
    await deleteKit(u.id, a.id);
    expect((await db.brandKit.findUniqueOrThrow({ where: { id: b.id } })).isDefault).toBe(true);
    expect(await db.brandKit.count({ where: { userId: u.id, isDefault: true } })).toBe(1);
  });

  it("deletes the logo object with the kit", async () => {
    const u = await mkUser();
    const k = await createKit(u.id, valid);
    const logoKey = brandKey(u.id, "logo/x.png");
    await putObject(logoKey, Buffer.from("x"), "image/png");
    await db.brandKit.update({ where: { id: k.id }, data: { logoKey } });
    await deleteKit(u.id, k.id);
    expect(await db.brandKit.count()).toBe(0);
  });

  it("rejects another user's kit everywhere", async () => {
    const u = await mkUser();
    const other = await mkUser();
    const kit = await createKit(u.id, valid);
    await expect(resolveKitChoice(other.id, kit.id)).rejects.toThrow("Không tìm thấy thương hiệu");
    await expect(deleteKit(other.id, kit.id)).rejects.toThrow("Không tìm thấy thương hiệu");
    await expect(setDefaultKit(other.id, kit.id)).rejects.toThrow("Không tìm thấy thương hiệu");
    await expect(updateKit(other.id, kit.id, valid)).rejects.toThrow("Không tìm thấy thương hiệu");
  });

  it("resolves absent / null / id", async () => {
    const u = await mkUser();
    const noKitUser = await mkUser();
    const defaultKit = await createKit(u.id, valid);
    expect(await resolveKitChoice(u.id, undefined)).toBe(defaultKit.id);
    expect(await resolveKitChoice(u.id, null)).toBeNull();
    expect(await resolveKitChoice(noKitUser.id, undefined)).toBeNull();
    expect(await resolveKitChoice(u.id, defaultKit.id)).toBe(defaultKit.id);
  });

  it("validates colours and font refs", async () => {
    const u = await mkUser();
    expect(KitInputSchema.safeParse({ ...valid, accent: "F9B800" }).success).toBe(false);
    expect(KitInputSchema.safeParse({ ...valid, accent: "F9B800" }).error?.issues[0].message).toBe("Mã màu không hợp lệ");
    await expect(createKit(u.id, { ...valid, headingFont: "bundled:comic-sans" })).rejects.toThrow("Font không tồn tại");
    await expect(createKit(u.id, { ...valid, bodyFont: "upload:nope" })).rejects.toThrow("Font không tồn tại");
    const other = await mkUser();
    const f = await db.brandFont.create({ data: { userId: other.id, family: "X", storageKey: "k", fileName: "x.ttf" } });
    await expect(createKit(u.id, { ...valid, bodyFont: `upload:${f.id}` })).rejects.toThrow("Font không tồn tại");
    await expect(createKit(other.id, { ...valid, bodyFont: `upload:${f.id}` })).resolves.toBeTruthy();
  });

  it("converts colours", () => {
    expect(hexToAss("#F9B800")).toBe("&H0000B8F9");
    expect(hexToFfmpeg("#f9b800")).toBe("0xF9B800");
  });

  it("nulls projects and sets when their kit is deleted", async () => {
    const u = await mkUser();
    const kit = await createKit(u.id, valid);
    const project = await db.project.create({ data: { userId: u.id, title: "P", config: {}, brandKitId: kit.id } });
    const set = await db.imageSet.create({
      data: { userId: u.id, purpose: "post", prompt: "p", aspectRatio: "1:1", count: 3, withText: false, brandKitId: kit.id },
    });
    await deleteKit(u.id, kit.id);
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).brandKitId).toBeNull();
    expect((await db.imageSet.findUniqueOrThrow({ where: { id: set.id } })).brandKitId).toBeNull();
  });
});
