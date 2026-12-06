import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { captionRender } from "@/lib/google/caption";
import sharp from "sharp";
import { PUT as putStyle } from "@/app/api/projects/[id]/style/route";
import { PATCH as patchScene } from "@/app/api/scenes/[sceneId]/route";
import { POST as uploadToScene } from "@/app/api/scenes/[sceneId]/upload/route";
import { POST as uploadAsset } from "@/app/api/projects/[id]/assets/route";
import { GET as listPresets, POST as savePreset } from "@/app/api/presets/route";
import { DELETE as deletePreset } from "@/app/api/presets/[id]/route";
import { GET as getStatus } from "@/app/api/projects/[id]/route";
import { db } from "@/lib/db";
import { getObject } from "@/lib/storage";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { resetDb } from "../helpers/db";
import { ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { jpeg, seedProject, seedScenes, validConfig } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(resetDb);

const cookieFor = async (userId: string) => `${SESSION_COOKIE}=${await createSession(userId)}`;
const json = (method: string, cookie: string, body?: unknown, url = "http://localhost/x") =>
  new Request(url, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const multipart = (cookie: string, fields: Record<string, string | File>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return new Request("http://localhost/x", { method: "POST", headers: { cookie }, body: form });
};
const file = (bytes: Buffer, name: string) => new File([new Uint8Array(bytes)], name);

describe("global style", () => {
  it("saves the project's global style", async () => {
    const { user, project } = await seedProject();
    const res = await putStyle(json("PUT", await cookieFor(user.id), { globalStyle: "Ánh sáng ấm, kho đồ Tết" }), ctx({ id: project.id }));
    expect(res.status).toBe(200);
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).globalStyle).toBe("Ánh sáng ấm, kho đồ Tết");
  });
});

describe("scene flags", () => {
  it("updates title and muteOnMerge without touching media; hasProduct resets image and video", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "k", videoStatus: "done", videoKey: "v" });
    const cookie = await cookieFor(user.id);
    await patchScene(json("PATCH", cookie, { title: "Mở đầu", muteOnMerge: true }), ctx({ sceneId: scene.id }));
    expect(await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).toMatchObject({ title: "Mở đầu", muteOnMerge: true, imageStatus: "done" });
    await patchScene(json("PATCH", cookie, { hasProduct: false }), ctx({ sceneId: scene.id }));
    expect(await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).toMatchObject({ hasProduct: false, imageStatus: "idle", videoStatus: "idle" });
  });

  it("hides other users' scenes", async () => {
    const { project } = await seedProject();
    const other = await seedProject();
    const [scene] = await seedScenes(project.id, 1);
    expect((await patchScene(json("PATCH", await cookieFor(other.user.id), { title: "x" }), ctx({ sceneId: scene.id }))).status).toBe(404);
  });
});

describe("upload into a scene", () => {
  it("stores an uploaded image as the scene image (PNG) and resets the video", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { videoStatus: "done", videoKey: "v" });
    const res = await uploadToScene(multipart(await cookieFor(user.id), { kind: "image", file: file(await jpeg(), "a.jpg") }), ctx({ sceneId: scene.id }));
    expect(res.status).toBe(200);
    const after = await db.scene.findUniqueOrThrow({ where: { id: scene.id } });
    expect(after).toMatchObject({ imageStatus: "done", videoStatus: "idle" });
    expect((await sharp(await getObject(after.imageKey!)).metadata()).format).toBe("png");
  });

  it("accepts an MP4 as the scene video and rejects other bytes", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "k" });
    const cookie = await cookieFor(user.id);
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64)]);
    expect((await uploadToScene(multipart(cookie, { kind: "video", file: file(mp4, "v.mp4") }), ctx({ sceneId: scene.id }))).status).toBe(200);
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).videoStatus).toBe("done");
    const bad = await uploadToScene(multipart(cookie, { kind: "video", file: file(Buffer.from("hello"), "v.mp4") }), ctx({ sceneId: scene.id }));
    expect(bad.status).toBe(400);
  });
});

describe("upload clears the OpenRouter mark", () => {
  it("an uploaded image clears imageVia and videoVia; an uploaded clip clears videoVia", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "k", videoStatus: "done", videoKey: "v" });
    await db.scene.update({ where: { id: scene.id }, data: { imageVia: "openrouter", videoVia: "openrouter" } });
    const cookie = await cookieFor(user.id);
    await uploadToScene(multipart(cookie, { kind: "image", file: file(await jpeg(), "a.jpg") }), ctx({ sceneId: scene.id }));
    expect(await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).toMatchObject({ imageVia: null, videoVia: null });

    await db.scene.update({ where: { id: scene.id }, data: { videoVia: "openrouter" } });
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64)]);
    await uploadToScene(multipart(cookie, { kind: "video", file: file(mp4, "v.mp4") }), ctx({ sceneId: scene.id }));
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).videoVia).toBeNull();
  });
});

describe("logo asset", () => {
  it("accepts a PNG logo and rejects JPEG", async () => {
    const { user, project } = await seedProject();
    const cookie = await cookieFor(user.id);
    const png = await sharp({ create: { width: 200, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    expect((await uploadAsset(multipart(cookie, { kind: "logo", file: file(png, "logo.png") }), ctx({ id: project.id }))).status).toBe(200);
    expect((await uploadAsset(multipart(cookie, { kind: "logo", file: file(await jpeg(), "logo.jpg") }), ctx({ id: project.id }))).status).toBe(400);
    expect(await db.asset.count({ where: { projectId: project.id, kind: "logo" } })).toBe(1);
  });
});

describe("presets", () => {
  it("saves without idea, product name or verbatim script, lists, and deletes only own presets", async () => {
    const { user } = await seedProject();
    const other = await seedProject();
    const cookie = await cookieFor(user.id);
    const res = await savePreset(json("POST", cookie, { name: "Review Tết", config: { ...validConfig, idea: "x", verbatimScript: "y" } }));
    expect(res.status).toBe(200);
    const { presets } = await (await listPresets(json("GET", cookie))).json();
    expect(presets).toHaveLength(1);
    expect(presets[0].config).not.toHaveProperty("idea");
    expect(presets[0].config).not.toHaveProperty("productName");
    expect(presets[0].config).not.toHaveProperty("verbatimScript");
    expect((await deletePreset(json("DELETE", await cookieFor(other.user.id)), ctx({ id: presets[0].id }))).status).toBe(404);
    expect((await deletePreset(json("DELETE", cookie), ctx({ id: presets[0].id }))).status).toBe(200);
  });
});

describe("status DTO", () => {
  it("exposes global style, scene title/flags and render progress", async () => {
    const { user, project } = await seedProject();
    await db.project.update({ where: { id: project.id }, data: { globalStyle: "GS" } });
    await seedScenes(project.id, 1);
    await db.scene.updateMany({ data: { title: "T", muteOnMerge: true } });
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "running", progress: 42, progressText: "Ghép video… 42%" } });
    const body = await (await getStatus(json("GET", await cookieFor(user.id)), ctx({ id: project.id }))).json();
    expect(body.project.globalStyle).toBe("GS");
    expect(body.project.hasProduct).toBe(true);
    expect(body.scenes[0]).toMatchObject({ title: "T", hasProduct: true, muteOnMerge: true });
    expect(body.scenes[0].flowPrompt).toContain("\"lời\"");
    expect(body.scenes[0].flowPrompt).toContain("9:16");
    expect(body.renders[0]).toMatchObject({ progress: 42, progressText: "Ghép video… 42%" });
  });
});

describe("idea project without a product", () => {
  it("gives flow video and image prompts that never mention a product", async () => {
    const { user, project } = await seedProject({ withAssets: false });
    await db.project.update({ where: { id: project.id }, data: { config: { ...validConfig, productName: "", templateId: "y_tuong", idea: "cô gái dắt mèo" } } });
    await seedScenes(project.id, 2);
    const body = await (await getStatus(json("GET", await cookieFor(user.id)), ctx({ id: project.id }))).json();
    expect(body.project.hasProduct).toBe(false);
    for (const s of body.scenes) {
      expect(s.flowPrompt).toBeTruthy();
      expect(s.flowImagePrompt).toBeTruthy();
      expect(s.flowPrompt).not.toMatch(/sản phẩm/i);
      expect(s.flowImagePrompt).not.toMatch(/sản phẩm/i);
    }
  });

  it("captions an idea render without a product", async () => {
    const { project } = await seedProject({ withAssets: false });
    await db.project.update({ where: { id: project.id }, data: { config: { ...validConfig, productName: "", templateId: "y_tuong", idea: "cô gái dắt mèo" } } });
    await seedScenes(project.id, 1);
    const render = await db.render.create({ data: { projectId: project.id, settings: {}, status: "done" } });
    const generateContent = vi.fn().mockResolvedValue({ text: JSON.stringify({ caption: "Chiều biển", hashtags: ["bien"] }) });
    await captionRender({ models: { generateContent } } as never, render.id);
    expect(String(generateContent.mock.calls[0][0].contents)).not.toMatch(/sản phẩm/i);
  });
});

describe("review fixes", () => {
  it("returns v1 configs upgraded so the Studio starts from the right voice", async () => {
    const { user, project } = await seedProject();
    await db.project.update({ where: { id: project.id }, data: { config: { ...validConfig, region: "bac", voice: "nam" } } });
    const body = await (await getStatus(json("GET", await cookieFor(user.id)), ctx({ id: project.id }))).json();
    expect(body.project.config).toMatchObject({ region: "bac", voice: "nam", voicePreset: "bac-nam-chuan" });
    expect(body.project.configValid).toBe(true);
  });

  it("refuses to upload into a scene while its image or video is being made", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "running" });
    const res = await uploadToScene(multipart(await cookieFor(user.id), { kind: "image", file: file(await jpeg(), "a.jpg") }), ctx({ sceneId: scene.id }));
    expect(res.status).toBe(409);
  });

  it("refuses to change Có sản phẩm while the scene is being made", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "k", videoStatus: "queued" });
    expect((await patchScene(json("PATCH", await cookieFor(user.id), { hasProduct: false }), ctx({ sceneId: scene.id }))).status).toBe(409);
  });

  it("refuses scene uploads while a merge is running", async () => {
    const { user, project } = await seedProject();
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: "k", videoStatus: "done", videoKey: "v" });
    await db.render.create({ data: { projectId: project.id, settings: {}, status: "running" } });
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64)]);
    const res = await uploadToScene(multipart(await cookieFor(user.id), { kind: "video", file: file(mp4, "v.mp4") }), ctx({ sceneId: scene.id }));
    expect(res.status).toBe(409);
  });
});
