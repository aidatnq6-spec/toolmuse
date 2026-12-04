import { describe, it, expect } from "vitest";
import { maskEmail, projectStage, type StageInput } from "@/lib/admin/office";

const sc = (imageStatus: string, videoStatus: string) => ({ imageStatus, videoStatus });
const done = (reviewStatus: "pending" | "approved" | "changes_requested") => ({ reviewStatus });
const p = (over: Partial<StageInput>): StageInput => ({ status: "scripted", scenes: [sc("done", "done")], latestRender: null, latestDone: null, ...over });

describe("projectStage", () => {
  it("is script while the script is being written, even with old scenes", () => {
    expect(projectStage(p({ status: "scripting" }))).toBe("script");
  });
  it("is draft without scenes", () => {
    expect(projectStage(p({ status: "draft", scenes: [] }))).toBe("draft");
  });
  it("is image while a scene has neither image nor video", () => {
    expect(projectStage(p({ scenes: [sc("done", "idle"), sc("idle", "idle")] }))).toBe("image");
  });
  it("treats a scene with a video as past the image step (Google Flow upload)", () => {
    expect(projectStage(p({ scenes: [sc("idle", "done"), sc("idle", "done")] }))).toBe("render");
  });
  it("is video while a scene still lacks its clip", () => {
    expect(projectStage(p({ scenes: [sc("done", "done"), sc("done", "running")] }))).toBe("video");
  });
  it("is render while the latest render is running, even with an older finished video", () => {
    expect(projectStage(p({ latestRender: { status: "running" }, latestDone: done("approved") }))).toBe("render");
  });
  it("is review for a finished render waiting for sign-off", () => {
    expect(projectStage(p({ latestRender: { status: "done" }, latestDone: done("pending") }))).toBe("review");
  });
  it("is changes when the boss sent it back", () => {
    expect(projectStage(p({ latestRender: { status: "done" }, latestDone: done("changes_requested") }))).toBe("changes");
  });
  it("is done once approved", () => {
    expect(projectStage(p({ latestRender: { status: "done" }, latestDone: done("approved") }))).toBe("done");
  });
  it("goes back to render when no finished video still has its file", () => {
    expect(projectStage(p({ latestRender: { status: "done" }, latestDone: null }))).toBe("render");
  });
  it("keeps an approved video when a later re-render failed", () => {
    expect(projectStage(p({ latestRender: { status: "failed" }, latestDone: done("approved") }))).toBe("done");
  });
});

describe("maskEmail", () => {
  it("keeps the first four letters and the domain", () => {
    expect(maskEmail("thuyhanh7286@gmail.com")).toBe("thuy…@gmail.com");
  });
  it("handles a very short local part", () => {
    expect(maskEmail("a@b.vn")).toBe("a…@b.vn");
  });
  it("handles a string without @", () => {
    expect(maskEmail("no-at-sign")).toBe("no-a…");
  });
});
