import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import sharp from "sharp";
import { GET as listProjects, POST as createProject } from "@/app/api/projects/route";
import { PUT as putConfig } from "@/app/api/projects/[id]/config/route";
import { POST as uploadAsset, DELETE as deleteAsset } from "@/app/api/projects/[id]/assets/route";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(resetDb);

const jsonReq = (method: string, cookie: string, body?: unknown) =>
  new Request("http://localhost/x", { method, headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

const jpeg = () => sharp({ create: { width: 64, height: 64, channels: 3, background: "#0a0" } }).jpeg().toBuffer();

async function upload(cookie: string, projectId: string, kind: string, bytes: Buffer, name = "a.jpg") {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new File([new Uint8Array(bytes)], name));
  return uploadAsset(new Request("http://localhost/x", { method: "POST", headers: { cookie }, body: form }), ctx({ id: projectId }));
}

async function newProject(cookie: string) {
  return (await (await createProject(jsonReq("POST", cookie, {}))).json()).id as string;
}

const config = {
  templateId: "review", faceMode: "lo_mat", visualStyle: "Vlog thực tế", mood: "Vui tươi, năng lượng", idea: "",
  productName: "Dê nỉ", dialogue: true, region: "nam", voice: "nu", speechRate: 1, speechMode: "tu_nhien", sceneCount: 4,
};

describe("projects API", () => {
  it("creates and lists only the caller's projects", async () => {
    const a = await authedUser("a@b.vn");
    const b = await authedUser("b@b.vn");
    await newProject(a.cookie);
    const list = await (await listProjects(jsonReq("GET", b.cookie))).json();
    expect(list.projects).toEqual([]);
    expect((await (await listProjects(jsonReq("GET", a.cookie))).json()).projects).toHaveLength(1);
  });

  it("saves a valid config and rejects an invalid one", async () => {
    const { cookie } = await authedUser();
    const id = await newProject(cookie);
    expect((await putConfig(jsonReq("PUT", cookie, config), ctx({ id }))).status).toBe(200);
    const bad = await putConfig(jsonReq("PUT", cookie, { ...config, sceneCount: 0 }), ctx({ id }));
    expect(bad.status).toBe(400);
  });

  it("autosaves a partial draft with ?draft=1 and merges it into the stored config", async () => {
    const { cookie } = await authedUser();
    const id = await newProject(cookie);
    const draftReq = (body: unknown) =>
      new Request("http://localhost/x?draft=1", { method: "PUT", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await putConfig(draftReq({ productName: "A" }), ctx({ id }))).status).toBe(200);
    expect((await putConfig(draftReq({ sceneCount: 3 }), ctx({ id }))).status).toBe(200);
    expect((await db.project.findUniqueOrThrow({ where: { id } })).config).toEqual({ productName: "A", sceneCount: 3 });
    expect((await putConfig(draftReq({ sceneCount: 99 }), ctx({ id }))).status).toBe(400);
    // A half-typed form: the valid field is kept, the invalid one is reported.
    const mixed = await putConfig(draftReq({ productName: "x".repeat(301), sceneCount: 5 }), ctx({ id }));
    expect(mixed.status).toBe(200);
    expect((await mixed.json()).invalid).toEqual(["productName"]);
    expect((await db.project.findUniqueOrThrow({ where: { id } })).config).toMatchObject({ productName: "A", sceneCount: 5 });
    expect((await putConfig(jsonReq("PUT", cookie, { productName: "A" }), ctx({ id }))).status).toBe(400);
  });

  it("stores an image as normalised JPEG", async () => {
    const { cookie } = await authedUser();
    const id = await newProject(cookie);
    const res = await upload(cookie, id, "product", await jpeg());
    expect(res.status).toBe(200);
    expect((await db.asset.findFirstOrThrow()).mime).toBe("image/jpeg");
  });

  it("rejects a third character image", async () => {
    const { cookie } = await authedUser();
    const id = await newProject(cookie);
    await upload(cookie, id, "character", await jpeg());
    await upload(cookie, id, "character", await jpeg());
    const res = await upload(cookie, id, "character", await jpeg());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Tối đa 2 ảnh nhân vật");
  });

  it("rejects HEIC before storing anything", async () => {
    const { cookie } = await authedUser();
    const id = await newProject(cookie);
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(32)]);
    const res = await upload(cookie, id, "product", heic, "IMG.HEIC");
    expect((await res.json()).error).toBe("Vui lòng chuyển ảnh sang JPG/PNG");
    expect(await db.asset.count()).toBe(0);
  });

  it("replaces the previous music track", async () => {
    const { cookie } = await authedUser();
    const id = await newProject(cookie);
    const mp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(100)]);
    await upload(cookie, id, "music", mp3, "a.mp3");
    await upload(cookie, id, "music", mp3, "b.mp3");
    expect(await db.asset.count({ where: { kind: "music" } })).toBe(1);
  });

  it("returns 404 for another user's project and deletes own assets", async () => {
    const a = await authedUser("a@b.vn");
    const b = await authedUser("b@b.vn");
    const id = await newProject(a.cookie);
    expect((await upload(b.cookie, id, "product", await jpeg())).status).toBe(404);
    await upload(a.cookie, id, "product", await jpeg());
    const asset = await db.asset.findFirstOrThrow();
    const del = await deleteAsset(new Request(`http://localhost/x?assetId=${asset.id}`, { method: "DELETE", headers: { cookie: a.cookie } }), ctx({ id }));
    expect(del.status).toBe(200);
    expect(await db.asset.count()).toBe(0);
  });
});

describe("draft autosave guards", () => {
  it("never stores a voice that belongs to another region", async () => {
    const { cookie } = await authedUser("v@b.vn");
    const id = await newProject(cookie);
    const draftReq = (body: unknown) =>
      new Request("http://localhost/x?draft=1", { method: "PUT", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
    await putConfig(draftReq({ region: "bac" }), ctx({ id }));
    const res = await putConfig(draftReq({ voicePreset: "nam-nu-chuan", sceneCount: 4 }), ctx({ id }));
    expect((await res.json()).invalid).toContain("voicePreset");
    expect((await db.project.findUniqueOrThrow({ where: { id } })).config).not.toHaveProperty("voicePreset");
  });
});
