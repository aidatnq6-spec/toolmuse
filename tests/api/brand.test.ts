import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { GET as listKitsRoute, POST as createKitRoute } from "@/app/api/brand/kits/route";
import { PATCH as patchKit, DELETE as deleteKitRoute } from "@/app/api/brand/kits/[id]/route";
import { POST as postLogo, DELETE as deleteLogo } from "@/app/api/brand/kits/[id]/logo/route";
import { GET as listFonts, POST as postFont } from "@/app/api/brand/fonts/route";
import { DELETE as deleteFont } from "@/app/api/brand/fonts/[id]/route";
import { GET as getBundled } from "@/app/api/brand/fonts/bundled/[file]/route";
import { db } from "@/lib/db";
import { stopQueue } from "@/lib/jobs/queue";
import { FONTS_DIR, VIETNAMESE_LETTERS } from "@/lib/brand/fonts";
import { headObject } from "@/lib/storage";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { latinOnlyFont } from "../helpers/fonts";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(resetDb);

const KIT = { name: "Chú Nâu", primary: "#112233", accent: "#ffaa00", text: "#ffffff", headingFont: "bundled:lexend", bodyFont: "bundled:be-vietnam-pro" };

const json = (cookie: string, method: string, body?: unknown) =>
  new Request("http://localhost/x", { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

const upload = (cookie: string, bytes: Buffer | Uint8Array, name: string, type = "application/octet-stream") => {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], name, { type }));
  return new Request("http://localhost/x", { method: "POST", headers: { cookie }, body: form });
};

const png = () => sharp({ create: { width: 64, height: 64, channels: 4, background: "#ff0000" } }).png().toBuffer();
const exists = (key: string) => headObject(key).then((h) => !!h, () => false);

async function makeKit(cookie: string, over: Record<string, unknown> = {}) {
  const res = await createKitRoute(json(cookie, "POST", { ...KIT, ...over }));
  expect(res.status).toBe(200);
  return (await res.json()) as { id: string };
}

describe("brand kits", () => {
  it("creates, lists, edits and deletes a kit", async () => {
    const { cookie } = await authedUser();
    const { id } = await makeKit(cookie);

    const list = await (await listKitsRoute(json(cookie, "GET"))).json();
    expect(list.kits).toHaveLength(1);
    expect(list.kits[0]).toMatchObject({ id, name: "Chú Nâu", isDefault: true, logoUrl: null, primary: "#112233", accent: "#FFAA00" });

    const patched = await patchKit(json(cookie, "PATCH", { ...KIT, name: "Chú Nâu 2" }), ctx({ id }));
    expect(patched.status).toBe(200);
    expect((await db.brandKit.findUniqueOrThrow({ where: { id } })).name).toBe("Chú Nâu 2");

    expect((await deleteKitRoute(json(cookie, "DELETE"), ctx({ id }))).status).toBe(200);
    expect(await db.brandKit.count()).toBe(0);
  });

  it("makes another kit the default with { isDefault: true }", async () => {
    const { cookie } = await authedUser();
    const a = await makeKit(cookie);
    const b = await makeKit(cookie, { name: "Hai" });
    const res = await patchKit(json(cookie, "PATCH", { isDefault: true }), ctx({ id: b.id }));
    expect(res.status).toBe(200);
    expect((await db.brandKit.findUniqueOrThrow({ where: { id: a.id } })).isDefault).toBe(false);
    expect((await db.brandKit.findUniqueOrThrow({ where: { id: b.id } })).isDefault).toBe(true);
  });

  it("refuses invalid input with 400", async () => {
    const { cookie } = await authedUser();
    const res = await createKitRoute(json(cookie, "POST", { ...KIT, primary: "red" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Mã màu không hợp lệ");
  });

  it("never shows or changes another user's kit", async () => {
    const a = await authedUser("a@b.vn");
    const b = await authedUser("b@b.vn");
    const { id } = await makeKit(a.cookie);
    expect((await (await listKitsRoute(json(b.cookie, "GET"))).json()).kits).toHaveLength(0);
    for (const res of [
      await patchKit(json(b.cookie, "PATCH", { ...KIT, name: "X" }), ctx({ id })),
      await patchKit(json(b.cookie, "PATCH", { isDefault: true }), ctx({ id })),
      await deleteKitRoute(json(b.cookie, "DELETE"), ctx({ id })),
      await postLogo(upload(b.cookie, await png(), "l.png", "image/png"), ctx({ id })),
      await deleteLogo(json(b.cookie, "DELETE"), ctx({ id })),
    ]) {
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe("Không tìm thấy thương hiệu");
    }
    expect(await db.brandKit.count()).toBe(1);
  });

  it("requires a login", async () => {
    expect((await listKitsRoute(new Request("http://localhost/x"))).status).toBe(401);
  });
});

describe("brand logo", () => {
  it("uploads a logo as PNG and replaces it (old key deleted)", async () => {
    const { cookie } = await authedUser();
    const { id } = await makeKit(cookie);

    expect((await postLogo(upload(cookie, await png(), "l.png", "image/png"), ctx({ id }))).status).toBe(200);
    const first = (await db.brandKit.findUniqueOrThrow({ where: { id } })).logoKey!;
    expect(first).toMatch(new RegExp(`/brand/kits/${id}/logo-.+\\.png$`));
    expect(await exists(first)).toBe(true);

    expect((await postLogo(upload(cookie, await png(), "l2.png", "image/png"), ctx({ id }))).status).toBe(200);
    const second = (await db.brandKit.findUniqueOrThrow({ where: { id } })).logoKey!;
    expect(second).not.toBe(first);
    expect(await exists(first)).toBe(false);
    expect(await exists(second)).toBe(true);

    const list = await (await listKitsRoute(json(cookie, "GET"))).json();
    expect(list.kits[0].logoUrl).toMatch(/^https?:\/\//);

    expect((await deleteLogo(json(cookie, "DELETE"), ctx({ id }))).status).toBe(200);
    expect((await db.brandKit.findUniqueOrThrow({ where: { id } })).logoKey).toBeNull();
    expect(await exists(second)).toBe(false);
  });

  it("refuses a logo that is not a PNG", async () => {
    const { cookie } = await authedUser();
    const { id } = await makeKit(cookie);
    const res = await postLogo(upload(cookie, Buffer.from("nope"), "l.png", "image/png"), ctx({ id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Logo phải là ảnh PNG (nền trong suốt)");
  });
});

describe("brand fonts", () => {
  it("accepts a full Vietnamese font and stores its family", async () => {
    const { cookie } = await authedUser();
    const res = await postFont(upload(cookie, readFileSync(join(FONTS_DIR, "Lexend-Regular.ttf")), "brand.ttf"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.family).toBe("Lexend");
    expect(body.fileName).toBe("brand.ttf");
    const list = await (await listFonts(json(cookie, "GET"))).json();
    expect(list.uploaded).toEqual([{ id: body.id, family: "Lexend", fileName: "brand.ttf" }]);
    expect(list.bundled).toContainEqual({ id: "lexend", family: "Lexend" });
  });

  it("refuses a font missing Vietnamese letters, naming them", async () => {
    const { cookie } = await authedUser();
    const res = await postFont(upload(cookie, latinOnlyFont(), "x.ttf"));
    expect(res.status).toBe(400);
    const expected = [...VIETNAMESE_LETTERS].filter((c) => !/^[a-z]$/.test(c)).slice(0, 10).join(", ");
    expect((await res.json()).error).toBe(`Font thiếu chữ: ${expected}`);
    expect(await db.brandFont.count()).toBe(0);
  });

  it("refuses a file that is not a font", async () => {
    const { cookie } = await authedUser();
    const res = await postFont(upload(cookie, Buffer.from("hello"), "x.ttf"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Không đọc được file font");
  });

  it("refuses a font over 5 MB and the 11th font", async () => {
    const { user, cookie } = await authedUser();
    const big = await postFont(upload(cookie, Buffer.alloc(5 * 1024 * 1024 + 1), "big.ttf"));
    expect(big.status).toBe(400);
    expect((await big.json()).error).toBe("Font quá lớn (tối đa 5 MB)");

    for (let i = 0; i < 10; i++) await db.brandFont.create({ data: { userId: user.id, family: `F${i}`, storageKey: `k${i}`, fileName: `f${i}.ttf` } });
    const res = await postFont(upload(cookie, readFileSync(join(FONTS_DIR, "Lexend-Regular.ttf")), "brand.ttf"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Tối đa 10 font tải lên");
  });

  it("refuses deleting a font a kit uses, then deletes it once free", async () => {
    const { cookie } = await authedUser();
    const up = await (await postFont(upload(cookie, readFileSync(join(FONTS_DIR, "Lexend-Regular.ttf")), "brand.ttf"))).json();
    const key = (await db.brandFont.findUniqueOrThrow({ where: { id: up.id } })).storageKey;
    const { id: kitId } = await makeKit(cookie, { headingFont: `upload:${up.id}` });

    const res = await deleteFont(json(cookie, "DELETE"), ctx({ id: up.id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Font đang dùng trong thương hiệu Chú Nâu");
    expect(await db.brandFont.count()).toBe(1);

    await patchKit(json(cookie, "PATCH", { ...KIT }), ctx({ id: kitId }));
    expect((await deleteFont(json(cookie, "DELETE"), ctx({ id: up.id }))).status).toBe(200);
    expect(await db.brandFont.count()).toBe(0);
    expect(await exists(key)).toBe(false);
  });

  it("404s for an unknown or foreign font", async () => {
    const a = await authedUser("a@b.vn");
    const b = await authedUser("b@b.vn");
    const up = await (await postFont(upload(a.cookie, readFileSync(join(FONTS_DIR, "Lexend-Regular.ttf")), "brand.ttf"))).json();
    expect((await deleteFont(json(b.cookie, "DELETE"), ctx({ id: up.id }))).status).toBe(404);
    expect((await deleteFont(json(a.cookie, "DELETE"), ctx({ id: "nope" }))).status).toBe(404);
  });

  it("serves bundled fonts publicly and only those", async () => {
    const ok = await getBundled(new Request("http://localhost/x"), ctx({ file: "Lexend-Bold.ttf" }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("font/ttf");
    expect(ok.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect((await ok.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    expect((await getBundled(new Request("http://localhost/x"), ctx({ file: "..%2F..%2Fpackage.json" }))).status).toBe(404);
    expect((await getBundled(new Request("http://localhost/x"), ctx({ file: "OFL.txt" }))).status).toBe(404);
  });
});
