import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { mockSceneImage, mockSceneVideo } from "@/lib/media/mock";
import { probe } from "@/lib/media/ffmpeg";
import { parseEnv } from "@/lib/env";

const landscape = () => sharp({ create: { width: 800, height: 600, channels: 3, background: "#c33" } }).jpeg().toBuffer();
const square = () => sharp({ create: { width: 500, height: 500, channels: 3, background: "#33c" } }).jpeg().toBuffer();

describe("MEDIA_MODE", () => {
  const base = Object.fromEntries(
    ["DATABASE_URL", "MUSE_MASTER_KEY", "SESSION_SECRET", "S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "GEMINI_TEXT_MODEL", "GEMINI_IMAGE_MODEL", "VIDEO_MODEL", "GEMINI_TTS_MODEL", "AUDIO_MODE", "SCENE_SECONDS"].map((k) => [k, process.env[k]]),
  );
  it("defaults to google and accepts mock", () => {
    expect(parseEnv(base).MEDIA_MODE).toBe("google");
    expect(parseEnv({ ...base, MEDIA_MODE: "mock" }).MEDIA_MODE).toBe("mock");
    expect(() => parseEnv({ ...base, MEDIA_MODE: "x" })).toThrow(/MEDIA_MODE/);
  });
});

describe("mockSceneImage", () => {
  it("makes a 1080x1920 PNG, alternating character and product references by scene", async () => {
    const refs = { character: [await landscape()], product: [await square()] };
    const first = await sharp(await mockSceneImage(refs, 0)).metadata();
    expect(first).toMatchObject({ format: "png", width: 1080, height: 1920 });
    const a = await sharp(await mockSceneImage(refs, 0)).stats();
    const b = await sharp(await mockSceneImage(refs, 1)).stats();
    expect(a.dominant).not.toEqual(b.dominant);
  });

  it("works with only product photos", async () => {
    const out = await mockSceneImage({ character: [], product: [await square()] }, 3);
    expect((await sharp(out).metadata()).height).toBe(1920);
  });
});

describe("mockSceneVideo", () => {
  it("animates the image into an mp4 of the requested length with an audio track", async () => {
    const img = await mockSceneImage({ character: [], product: [await square()] }, 0);
    const mp4 = await mockSceneVideo(img, 3);
    const dir = mkdtempSync(join(tmpdir(), "muse-mock-"));
    writeFileSync(join(dir, "v.mp4"), mp4);
    const info = await probe(join(dir, "v.mp4"));
    expect(info.duration).toBeGreaterThan(2.8);
    expect(info.duration).toBeLessThan(3.3);
    expect(info).toMatchObject({ width: 1080, height: 1920, hasAudio: true });
  }, 60_000);
});

describe("mock media 16:9", () => {
  it("makes landscape images and videos", async () => {
    const img = await mockSceneImage({ character: [], product: [await square()] }, 0, "16:9");
    expect(await sharp(img).metadata()).toMatchObject({ width: 1920, height: 1080 });
    const mp4 = await mockSceneVideo(img, 3, "16:9");
    const dir = mkdtempSync(join(tmpdir(), "muse-mock-"));
    writeFileSync(join(dir, "v.mp4"), mp4);
    expect(await probe(join(dir, "v.mp4"))).toMatchObject({ width: 1920, height: 1080 });
  }, 60_000);
});

describe("mockSceneImage without photos", () => {
  it("makes a plain frame of the right size", async () => {
    const tall = await sharp(await mockSceneImage({ character: [], product: [] }, 0, "9:16")).metadata();
    expect([tall.format, tall.width, tall.height]).toEqual(["png", 1080, 1920]);
    const wide = await sharp(await mockSceneImage({ character: [], product: [] }, 3, "16:9")).metadata();
    expect([wide.width, wide.height]).toEqual([1920, 1080]);
  });
});
