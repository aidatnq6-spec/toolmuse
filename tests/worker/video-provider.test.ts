import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";

const { orVideo } = vi.hoisted(() => {
  process.env.MEDIA_MODE = "offline";
  return { orVideo: vi.fn() };
});
vi.mock("@/lib/openrouter/video", async (orig) => ({ ...(await orig<object>()), generateSceneVideoOpenRouter: orVideo }));

import { db } from "@/lib/db";
import { saveUserKey, getUserKey, validateOpenRouterKey } from "@/lib/apikey";
import { handleSceneVideo } from "@/worker/handlers/scene-video";
import { POST as videosRoute } from "@/app/api/projects/[id]/scenes/videos/route";
import { GET as getKey, POST as postKey } from "@/app/api/api-key/route";
import { ProjectConfigSchema, estimateVideoCost } from "@/lib/project/options";
import { putObject, projectKey } from "@/lib/storage";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { stopQueue } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";
import { ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { seedProject, seedScenes, validConfig } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(async () => {
  await resetDb();
  orVideo.mockReset();
});

const cookieFor = async (userId: string) => `${SESSION_COOKIE}=${await createSession(userId)}`;

describe("per-provider keys", () => {
  it("stores a Google and an OpenRouter key side by side", async () => {
    const { user } = await seedProject();
    await saveUserKey(user.id, "sk-or-v1-abcdefghijklmnopqrstuvwxyz0001", "openrouter");
    expect(await getUserKey(user.id, "openrouter")).toBe("sk-or-v1-abcdefghijklmnopqrstuvwxyz0001");
    expect(await getUserKey(user.id)).toBe("AIzaSyTESTKEY000000000000000000000000");
  });

  it("validates an OpenRouter key: 401 is invalid, 200 or 403 is a working key", async () => {
    const resp = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;
    expect(await validateOpenRouterKey("k", resp(401))).toEqual({ ok: false, reason: "invalid" });
    expect(await validateOpenRouterKey("k", resp(403))).toEqual({ ok: true });
    expect(await validateOpenRouterKey("k", resp(200))).toEqual({ ok: true });
  });

  it("the settings API saves and shows the OpenRouter key by provider", async () => {
    const { user } = await seedProject();
    const cookie = await cookieFor(user.id);
    const req = (method: string, body?: unknown) =>
      new Request("http://localhost/x?provider=openrouter", { method, headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 403 }));
    try {
      expect((await postKey(req("POST", { apiKey: "sk-or-v1-abcdefghijklmnopqrstuvwxyz0001" }))).status).toBe(200);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(await (await getKey(req("GET"))).json()).toEqual({ last4: "0001" });
  });
});

describe("video provider per project", () => {
  it("defaults to Google and accepts OpenRouter", () => {
    expect(ProjectConfigSchema.parse(validConfig).videoProvider).toBe("google");
    expect(ProjectConfigSchema.parse({ ...validConfig, videoProvider: "openrouter" }).videoProvider).toBe("openrouter");
  });

  it("estimates cost per provider", () => {
    const g = estimateVideoCost(ProjectConfigSchema.parse(validConfig));
    const o = estimateVideoCost(ProjectConfigSchema.parse({ ...validConfig, videoProvider: "openrouter" }));
    expect(g.note).toContain("Gemini Omni");
    expect(o.note).toContain("OpenRouter");
    expect(o.usd).toBeCloseTo(4 * 8 * 0.05, 5);
  });

  async function projectWithImage(provider: "google" | "openrouter", withOrKey = true) {
    const { user, project } = await seedProject();
    await db.project.update({ where: { id: project.id }, data: { config: { ...validConfig, videoProvider: provider } } });
    if (withOrKey) await saveUserKey(user.id, "sk-or-v1-abcdefghijklmnopqrstuvwxyz0001", "openrouter");
    const key = projectKey(user.id, project.id, "scenes/0/image.png");
    const sharp = (await import("sharp")).default;
    await putObject(key, await sharp({ create: { width: 108, height: 192, channels: 3, background: "#c33" } }).png().toBuffer(), "image/png");
    const [scene] = await seedScenes(project.id, 1, { imageStatus: "done", imageKey: key });
    const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "scene_video", sceneId: scene.id } });
    return { user, project, scene, job };
  }

  it("calls OpenRouter with the OpenRouter key even in offline mode", async () => {
    orVideo.mockResolvedValue(Buffer.from("or-mp4"));
    const { scene, job } = await projectWithImage("openrouter");
    await handleSceneVideo(job, { apiKey: "google-key" });
    expect(orVideo).toHaveBeenCalledTimes(1);
    expect(orVideo.mock.calls[0][0]).toBe("sk-or-v1-abcdefghijklmnopqrstuvwxyz0001");
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).videoStatus).toBe("done");
  });

  it("fails the scene clearly when the OpenRouter key is missing", async () => {
    const { scene, job } = await projectWithImage("openrouter", false);
    await expect(handleSceneVideo(job, { apiKey: "g" })).rejects.toMatchObject({ userMessage: "Bạn chưa nhập API key OpenRouter" });
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).error).toBe("Bạn chưa nhập API key OpenRouter");
  });

  it("keeps the local test video for Google projects in offline mode", async () => {
    const { scene, job } = await projectWithImage("google");
    await handleSceneVideo(job, { apiKey: "" });
    expect(orVideo).not.toHaveBeenCalled();
    expect((await db.scene.findUniqueOrThrow({ where: { id: scene.id } })).videoStatus).toBe("done");
  }, 60_000);

  it("refuses to queue OpenRouter videos without an OpenRouter key", async () => {
    const { user, project } = await projectWithImage("openrouter", false);
    const res = await videosRoute(new Request("http://localhost/x", { method: "POST", headers: { cookie: await cookieFor(user.id) } }), ctx({ id: project.id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Bạn chưa nhập API key OpenRouter");
  });
});
