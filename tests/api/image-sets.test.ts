import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import sharp from "sharp";
import { GET as list, POST as create } from "@/app/api/image-sets/route";
import { GET as detail, DELETE as remove } from "@/app/api/image-sets/[id]/route";
import { POST as retryIdeas } from "@/app/api/image-sets/[id]/retry/route";
import { POST as regenerate } from "@/app/api/images/[imageId]/regenerate/route";
import { PUT as editText } from "@/app/api/images/[imageId]/text/route";
import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { createKit } from "@/lib/brand/kits";
import { stopQueue } from "@/lib/jobs/queue";
import { headObject, putObject } from "@/lib/storage";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(resetDb);

const png = () => sharp({ create: { width: 64, height: 64, channels: 4, background: "#ff0000" } }).png().toBuffer();
const file = async (name: string) => new File([new Uint8Array(await png())], name, { type: "image/png" });
const DATA = { purpose: "ad", prompt: "Máy lọc nước Kangaroo", aspectRatio: "1:1", count: 4, withText: true, textPosition: "tren" };

async function user(withKey = true, email = "a@b.vn") {
  const a = await authedUser(email);
  if (withKey) await saveUserKey(a.user.id, "AIzaSyTESTKEY000000000000000000000000");
  return a;
}

async function send(cookie: string, data: unknown, files: Record<string, File[]> = {}) {
  const form = new FormData();
  form.set("data", JSON.stringify(data));
  for (const [kind, list] of Object.entries(files)) for (const f of list) form.append(kind, f);
  return create(new Request("http://localhost/x", { method: "POST", headers: { cookie }, body: form }));
}

const req = (cookie: string, method = "GET", body?: unknown) =>
  new Request("http://localhost/x", { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

/** A set with one finished image (base + output stored). */
async function seedDone(userId: string) {
  const set = await db.imageSet.create({
    data: { userId, purpose: "ad", prompt: "p", aspectRatio: "1:1", count: 3, withText: true, textPosition: "tren", status: "done" },
  });
  const baseKey = `u/${userId}/img/${set.id}/base-0.png`;
  const outputKey = `u/${userId}/img/${set.id}/out-0.png`;
  await putObject(baseKey, await png(), "image/png");
  await putObject(outputKey, await png(), "image/png");
  const image = await db.generatedImage.create({ data: { setId: set.id, index: 0, idea: "ý", headline: "Cũ", status: "done", baseKey, outputKey } });
  return { set, image, baseKey, outputKey };
}

describe("POST /api/image-sets", () => {
  it("creates the set with its photos and queues the ideas job outside any project", async () => {
    const { cookie } = await user();
    const res = await send(cookie, DATA, { product: [await file("a.png"), await file("b.png")], logo: [await file("logo.png")] });
    expect(res.status).toBe(200);
    const { id } = await res.json();
    const set = await db.imageSet.findUniqueOrThrow({ where: { id }, include: { assets: true } });
    expect(set).toMatchObject({ purpose: "ad", count: 4, aspectRatio: "1:1", withText: true, textPosition: "tren", status: "queued" });
    expect(set.assets.map((a) => a.kind).sort()).toEqual(["logo", "product", "product"]);
    expect(set.assets.every((a) => a.storageKey.startsWith(`u/${set.userId}/img/${id}/ref/`))).toBe(true);
    const jobs = await db.job.findMany();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ type: "image_ideas", imageSetId: id, projectId: null, status: "queued" });
  });

  const kitInput = { name: "K", primary: "#112233", accent: "#F9B800", text: "#FFFFFF", headingFont: "bundled:montserrat", bodyFont: "bundled:lexend" };

  it("stores the chosen kit and useLogo on the set; no kit given means the default, null means none", async () => {
    const { cookie, user: u } = await user();
    const a = await createKit(u.id, kitInput);
    const b = await createKit(u.id, { ...kitInput, name: "B" });
    await db.brandKit.update({ where: { id: a.id }, data: { isDefault: true } });
    const get = async (extra: object) => db.imageSet.findUniqueOrThrow({ where: { id: (await (await send(cookie, { ...DATA, ...extra })).json()).id } });
    expect(await get({})).toMatchObject({ brandKitId: a.id, useLogo: true });
    expect(await get({ brandKitId: b.id, useLogo: false })).toMatchObject({ brandKitId: b.id, useLogo: false });
    expect(await get({ brandKitId: null })).toMatchObject({ brandKitId: null });
  });

  it("another user's kit gives 404 and stores nothing", async () => {
    const { cookie } = await user();
    const other = await user(true, "c@d.vn");
    const kit = await createKit(other.user.id, kitInput);
    const res = await send(cookie, { ...DATA, brandKitId: kit.id });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Không tìm thấy thương hiệu");
    expect(await db.imageSet.count()).toBe(0);
    expect(await db.job.count()).toBe(0);
  });

  it("refuses an aspect the purpose does not offer, a count outside 3–5 and too many photos", async () => {
    const { cookie } = await user();
    expect((await send(cookie, { ...DATA, purpose: "post", aspectRatio: "16:9" })).status).toBe(400);
    expect((await send(cookie, { ...DATA, count: 6 })).status).toBe(400);
    expect((await send(cookie, { ...DATA, prompt: "a" })).status).toBe(400);
    const tooMany = await Promise.all([1, 2, 3].map((n) => file(`${n}.png`)));
    expect((await send(cookie, DATA, { character: tooMany })).status).toBe(400);
    expect(await db.imageSet.count()).toBe(0);
  });

  it("asks for the Google key first", async () => {
    const { cookie } = await user(false);
    const res = await send(cookie, DATA);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Bạn chưa nhập API key");
  });
});

describe("GET /api/image-sets", () => {
  it("lists and shows only the user's own sets", async () => {
    const me = await user();
    const other = await user(true, "c@d.vn");
    const { set } = await seedDone(me.user.id);
    const mine = await (await list(req(me.cookie))).json();
    expect(mine.sets).toHaveLength(1);
    expect(mine.sets[0]).toMatchObject({ id: set.id, purpose: "ad", count: 3 });
    expect(mine.sets[0].coverUrl).toContain("out-0.png");
    expect((await (await list(req(other.cookie))).json()).sets).toHaveLength(0);

    const dto = await (await detail(req(me.cookie), ctx({ id: set.id }))).json();
    expect(dto.images[0]).toMatchObject({ index: 0, status: "done", headline: "Cũ" });
    expect(dto.images[0].downloadUrl).toContain("anh-1.png");
    expect((await detail(req(other.cookie), ctx({ id: set.id }))).status).toBe(404);
  });
});

describe("OpenRouter mark", () => {
  it("shows via openrouter on a finished image only", async () => {
    const { user: u, cookie } = await user();
    const { set, image } = await seedDone(u.id);
    await db.generatedImage.update({ where: { id: image.id }, data: { via: "openrouter" } });
    const other = await db.generatedImage.create({ data: { setId: set.id, index: 1, idea: "i", status: "running", via: "openrouter" } });
    const dto = await (await detail(req(cookie), ctx({ id: set.id }))).json();
    const byId = Object.fromEntries(dto.images.map((i: { id: string; via?: string }) => [i.id, i.via]));
    expect(byId).toEqual({ [image.id]: "openrouter", [other.id]: undefined });
  });
});

describe("image actions", () => {
  it("regenerates one image and refuses while it is busy", async () => {
    const { user: u, cookie } = await user();
    const { image } = await seedDone(u.id);
    expect((await regenerate(req(cookie, "POST"), ctx({ imageId: image.id }))).status).toBe(200);
    expect((await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } })).status).toBe("queued");
    expect(await db.job.findFirst({ where: { type: "image_gen", imageId: image.id } })).toBeTruthy();
    const busy = await regenerate(req(cookie, "POST"), ctx({ imageId: image.id }));
    expect(busy.status).toBe(409);
    expect((await busy.json()).error).toBe("Ảnh đang được tạo, vui lòng đợi");
  });

  it("edits the text of a finished image and re-runs only the text step", async () => {
    const { user: u, cookie } = await user();
    const { image } = await seedDone(u.id);
    const res = await editText(req(cookie, "PUT", { headline: "Giảm 30%", subline: "Mua ngay", textPosition: "duoi" }), ctx({ imageId: image.id }));
    expect(res.status).toBe(200);
    expect(await db.generatedImage.findUniqueOrThrow({ where: { id: image.id } })).toMatchObject({
      headline: "Giảm 30%",
      subline: "Mua ngay",
      textPosition: "duoi",
      status: "queued",
    });
    expect(await db.job.count({ where: { type: "image_text", imageId: image.id } })).toBe(1);
  });

  it("refuses a headline over 60 characters and other users' images", async () => {
    const { user: u, cookie } = await user();
    const other = await user(true, "c@d.vn");
    const { image } = await seedDone(u.id);
    expect((await editText(req(cookie, "PUT", { headline: "x".repeat(61), subline: null }), ctx({ imageId: image.id }))).status).toBe(400);
    expect((await editText(req(other.cookie, "PUT", { headline: "ok", subline: null }), ctx({ imageId: image.id }))).status).toBe(404);
    expect((await regenerate(req(other.cookie, "POST"), ctx({ imageId: image.id }))).status).toBe(404);
  });
});

describe("failed sets", () => {
  it("are listed as failed, both when the ideas step failed and when every image failed", async () => {
    const { user: u, cookie } = await user();
    const ideasFailed = await db.imageSet.create({ data: { userId: u.id, purpose: "post", prompt: "p", aspectRatio: "4:5", count: 3, withText: false, status: "failed", error: "x" } });
    const allFailed = await db.imageSet.create({ data: { userId: u.id, purpose: "post", prompt: "p", aspectRatio: "4:5", count: 3, withText: false, status: "done" } });
    await db.generatedImage.create({ data: { setId: allFailed.id, index: 0, idea: "i", status: "failed", error: "x" } });
    const working = await db.imageSet.create({ data: { userId: u.id, purpose: "post", prompt: "p", aspectRatio: "4:5", count: 3, withText: false } });
    const { sets } = await (await list(req(cookie))).json();
    const state = Object.fromEntries(sets.map((s: { id: string; state: string }) => [s.id, s.state]));
    expect(state).toEqual({ [ideasFailed.id]: "failed", [allFailed.id]: "failed", [working.id]: "working" });
  });

  it("can retry the ideas step, only when it failed and only for the owner", async () => {
    const { user: u, cookie } = await user();
    const other = await user(true, "c@d.vn");
    const set = await db.imageSet.create({ data: { userId: u.id, purpose: "post", prompt: "p", aspectRatio: "4:5", count: 3, withText: false, status: "failed", error: "x" } });
    expect((await retryIdeas(req(other.cookie, "POST"), ctx({ id: set.id }))).status).toBe(404);
    expect((await retryIdeas(req(cookie, "POST"), ctx({ id: set.id }))).status).toBe(200);
    expect(await db.imageSet.findUniqueOrThrow({ where: { id: set.id } })).toMatchObject({ status: "queued", error: null });
    expect(await db.job.count({ where: { type: "image_ideas", imageSetId: set.id } })).toBe(1);
    expect((await retryIdeas(req(cookie, "POST"), ctx({ id: set.id }))).status).toBe(409);
  });
});

describe("DELETE /api/image-sets/[id]", () => {
  it("removes the set and its stored files", async () => {
    const { user: u, cookie } = await user();
    const { set, baseKey, outputKey } = await seedDone(u.id);
    expect((await remove(req(cookie, "DELETE"), ctx({ id: set.id }))).status).toBe(200);
    expect(await db.imageSet.count()).toBe(0);
    expect(await headObject(baseKey)).toBeNull();
    expect(await headObject(outputKey)).toBeNull();
  });
});
