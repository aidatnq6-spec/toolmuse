import { describe, it, expect } from "vitest";
import { buildFlowPrompt, assignClipsToScenes, planBulkUpload } from "@/lib/project/flow";
import { ProjectConfigSchema } from "@/lib/project/options";
import { validConfig } from "../helpers/fixtures";

const config = ProjectConfigSchema.parse(validConfig);
const scene = { title: "Mở đầu", description: "Cô gái cầm con dê nỉ trong phòng khách", camera: "trung cảnh", action: "giơ sản phẩm", dialogue: "Mấy bà ơi xem nè!" };

describe("buildFlowPrompt", () => {
  it("contains the scene, global style, Vietnamese dialogue with the chosen voice, ratio and length", () => {
    const p = buildFlowPrompt(scene, config, "Ánh sáng ấm, đồ Tết", 8);
    for (const part of ["Cô gái cầm con dê nỉ", "Ánh sáng ấm, đồ Tết", "Mấy bà ơi xem nè!", "giọng miền Nam (Sài Gòn)", "9:16", "8 giây"]) {
      expect(p).toContain(part);
    }
  });
  it("says landscape for 16:9 projects", () => {
    expect(buildFlowPrompt(scene, { ...config, aspectRatio: "16:9" }, "", 8)).toContain("16:9");
  });
});

describe("assignClipsToScenes", () => {
  const scenes = [0, 1, 2, 3].map((index) => ({ id: `s${index}`, index }));

  it("orders files by the number in their name, so clip 10 comes after clip 2", () => {
    const files = ["canh-10.mp4", "canh-2.mp4", "canh-1.mp4"].map((name) => ({ name }));
    expect(assignClipsToScenes(files, [...scenes, { id: "s9", index: 9 }, { id: "s10", index: 10 }]).map((a) => [a.file.name, a.sceneId])).toEqual([
      ["canh-1.mp4", "s0"],
      ["canh-2.mp4", "s1"],
      ["canh-10.mp4", "s2"],
    ]);
  });

  it("ignores extra files beyond the number of scenes", () => {
    const files = ["a1.mp4", "a2.mp4", "a3.mp4", "a4.mp4", "a5.mp4"].map((name) => ({ name }));
    expect(assignClipsToScenes(files, scenes)).toHaveLength(4);
  });
});

describe("planBulkUpload", () => {
  const scenes = [0, 1, 2, 3].map((index) => ({ id: `s${index}`, index }));
  it("matches files to scenes by natural name order and counts the extras", () => {
    const files = ["canh 10.png", "canh 2.png", "canh 1.png", "canh 3.png", "canh 4.png"].map((name) => ({ name }));
    const { pairs, skipped } = planBulkUpload(files, scenes);
    expect(pairs.map((p) => [p.sceneId, p.file.name])).toEqual([
      ["s0", "canh 1.png"],
      ["s1", "canh 2.png"],
      ["s2", "canh 3.png"],
      ["s3", "canh 4.png"],
    ]);
    expect(skipped).toBe(1);
  });
  it("fills only the first scenes when there are fewer files", () => {
    const { pairs, skipped } = planBulkUpload([{ name: "b.png" }, { name: "a.png" }], scenes);
    expect(pairs.map((p) => p.sceneId)).toEqual(["s0", "s1"]);
    expect(skipped).toBe(0);
  });
});
