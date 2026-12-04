import { describe, it, expect } from "vitest";
import { parseEnv } from "@/lib/env";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  MUSE_MASTER_KEY: Buffer.alloc(32, 1).toString("base64"),
  SESSION_SECRET: "x".repeat(32),
  S3_ENDPOINT: "http://localhost:9000",
  S3_REGION: "auto",
  S3_BUCKET: "muse",
  S3_ACCESS_KEY_ID: "a",
  S3_SECRET_ACCESS_KEY: "b",
  GEMINI_TEXT_MODEL: "t",
  GEMINI_IMAGE_MODEL: "i",
  VIDEO_MODEL: "v",
  GEMINI_TTS_MODEL: "s",
  AUDIO_MODE: "tts",
  SCENE_SECONDS: "8",
};

describe("parseEnv", () => {
  it("returns a typed object with SCENE_SECONDS as a number", () => {
    const env = parseEnv(valid);
    expect(env.SCENE_SECONDS).toBe(8);
    expect(env.AUDIO_MODE).toBe("tts");
  });
  it("throws when MUSE_MASTER_KEY is missing", () => {
    expect(() => parseEnv({ ...valid, MUSE_MASTER_KEY: undefined })).toThrow(/MUSE_MASTER_KEY/);
  });
  it("throws when MUSE_MASTER_KEY is not 32 bytes", () => {
    expect(() => parseEnv({ ...valid, MUSE_MASTER_KEY: Buffer.alloc(16).toString("base64") })).toThrow(/MUSE_MASTER_KEY/);
  });
  it("throws on unknown AUDIO_MODE", () => {
    expect(() => parseEnv({ ...valid, AUDIO_MODE: "x" })).toThrow(/AUDIO_MODE/);
  });
});

describe("SCENE_SECONDS", () => {
  it("must fit Gemini Omni's 3–15 second clips", () => {
    expect(() => parseEnv({ ...valid, SCENE_SECONDS: "20" })).toThrow(/SCENE_SECONDS/);
    expect(() => parseEnv({ ...valid, SCENE_SECONDS: "2" })).toThrow(/SCENE_SECONDS/);
  });
});
