import { describe, it, expect } from "vitest";
import { stepState } from "@/lib/project/step-state";
import type { ProjectStatusDTO, SceneDTO, StepStatus } from "@/lib/project/status";

const scene = (i: number, imageStatus: StepStatus, videoStatus: StepStatus): SceneDTO => ({
  id: `s${i}`, index: i, title: "", hasProduct: true, muteOnMerge: false, flowPrompt: null, flowImagePrompt: null,
  description: "d", camera: "c", action: "a", dialogue: "x", imageStatus, videoStatus,
});

const dto = (scenes: SceneDTO[], renderStatus?: StepStatus): ProjectStatusDTO => ({
  project: { id: "p", title: "P", status: "draft", config: {}, configValid: true, globalStyle: "", hasProduct: true },
  brandKit: null,
  assets: [],
  scenes,
  renders: renderStatus ? [{ id: "r", status: renderStatus, caption: null, hashtags: [], progress: 0, expired: false, review: { status: "pending", note: null, reviewedAt: null }, posts: [], publishTargets: [], sheetPending: false, createdAt: "" }] : [],
  scriptJob: null,
  costEstimate: null,
  speechBudget: 24,
  mockMedia: true,
  mediaMode: "mock",
});

describe("stepState", () => {
  it("starts at step 1 with no scenes", () => {
    expect(stepState(dto([]))).toMatchObject({ next: 1, done: [false, false, false, false] });
  });

  it("moves to step 2 once the script exists and counts images", () => {
    const s = stepState(dto([0, 1, 2, 3].map((i) => scene(i, "idle", "idle"))));
    expect(s).toMatchObject({ next: 2, done: [true, false, false, false] });
    expect(s.counts.images).toEqual([0, 4]);
  });

  it("moves to step 3 when all 4 images are done", () => {
    const s = stepState(dto([0, 1, 2, 3].map((i) => scene(i, "done", "idle"))));
    expect(s).toMatchObject({ next: 3, done: [true, true, false, false] });
    expect(s.counts.videos).toEqual([0, 4]);
  });

  it("moves to step 4 when all videos are done", () => {
    expect(stepState(dto([0, 1].map((i) => scene(i, "done", "done"))))).toMatchObject({ next: 4, done: [true, true, true, false] });
  });

  it("marks everything done after a finished merge", () => {
    expect(stepState(dto([scene(0, "done", "done")], "done")).done).toEqual([true, true, true, true]);
  });

  it("reports what is running", () => {
    expect(stepState(dto([scene(0, "running", "idle")])).running).toEqual([false, true, false, false]);
  });
});
