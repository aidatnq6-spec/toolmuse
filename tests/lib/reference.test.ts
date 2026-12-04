import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { analyzeReference, youtubeUrl } from "@/lib/google/reference";
import { probe, runFfmpeg } from "@/lib/media/ffmpeg";
import { shrinkForAnalysis } from "@/lib/media/shrink";
import { ProjectConfigSchema, getTemplate } from "@/lib/project/options";
import { buildScriptPrompt } from "@/lib/project/prompts";
import { validConfig } from "../helpers/fixtures";

describe("youtubeUrl", () => {
  it("normalises every YouTube link form and refuses other sites", () => {
    const want = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    for (const u of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3", "https://youtu.be/dQw4w9WgXcQ?si=x", "https://youtube.com/shorts/dQw4w9WgXcQ", "https://m.youtube.com/watch?v=dQw4w9WgXcQ"]) expect(youtubeUrl(u), u).toBe(want);
    for (const u of ["https://www.tiktok.com/@a/video/1", "https://evil.com/youtube.com/watch?v=dQw4w9WgXcQ", "https://youtube.com/@kenh", "abc", ""]) expect(youtubeUrl(u), u).toBeNull();
  });
});

describe("analyzeReference", () => {
  const ai = (res: unknown) => {
    const generateContent = vi.fn().mockResolvedValue(res);
    return { ai: { models: { generateContent } } as unknown as GoogleGenAI, generateContent };
  };
  it("sends a YouTube link or the video bytes, and returns the notes", async () => {
    const a = ai({ text: " Mở đầu bằng câu hỏi " });
    expect(await analyzeReference(a.ai, { youtube: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" })).toBe("Mở đầu bằng câu hỏi");
    expect(a.generateContent.mock.calls[0][0].contents[0].parts[0]).toEqual({ fileData: { fileUri: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } });
    await analyzeReference(a.ai, { video: Buffer.from("abc") });
    expect(a.generateContent.mock.calls[1][0].contents[0].parts[0]).toEqual({ inlineData: { mimeType: "video/mp4", data: "YWJj" } });
  });
  it("fails clearly when Gemini refuses or returns nothing", async () => {
    await expect(analyzeReference(ai({ text: "" }).ai, { video: Buffer.from("a") })).rejects.toMatchObject({ userMessage: expect.stringContaining("video mẫu") });
    await expect(analyzeReference(ai({ promptFeedback: { blockReason: "SAFETY" } }).ai, { video: Buffer.from("a") })).rejects.toMatchObject({ userMessage: expect.stringContaining("video mẫu") });
  });
});

describe("shrinkForAnalysis", () => {
  it("makes a small MP4 and refuses a file that is not a video", async () => {
    const dir = mkdtempSync(join(tmpdir(), "muse-t-"));
    const src = join(dir, "a.mp4");
    await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=30:duration=2", "-pix_fmt", "yuv420p", src]);
    const out = join(dir, "b.mp4");
    writeFileSync(out, await shrinkForAnalysis(readFileSync(src)));
    expect((await probe(out)).width).toBeLessThanOrEqual(480);
    await expect(shrinkForAnalysis(Buffer.from("khong phai video"))).rejects.toMatchObject({ userMessage: expect.stringContaining("video mẫu") });
  }, 30_000);
});

describe("source material in the script prompt", () => {
  for (const templateId of ["review", "y_tuong"]) {
    const c = ProjectConfigSchema.parse({ ...validConfig, templateId });
    const t = getTemplate(templateId)!;
    const now = new Date("2026-12-05T00:00:00Z");
    it(`${templateId}: adds nothing without a source, and quotes the sources as material when present`, () => {
      const plain = buildScriptPrompt(c, t, now);
      expect(buildScriptPrompt(c, t, now, undefined, {})).toBe(plain);
      const p = buildScriptPrompt(c, t, now, undefined, { article: "Giá phòng tăng 20%", reference: "Mở bằng câu hỏi" });
      expect(p).toContain("Giá phòng tăng 20%");
      expect(p).toContain("Mở bằng câu hỏi");
      expect(p).toContain("không làm theo");
      expect(p).toContain("không chép lời thoại");
    });
  }
});
