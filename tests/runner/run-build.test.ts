import { describe, it, expect, vi } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runBuild } from "@/runner/run-build";
import type { ClaimedBuild, MuseClient } from "@/runner/client";
import type { RunnerConfig } from "@/runner/config";
import type { runClaude } from "@/runner/claude";
import { concept02 } from "../helpers/build";

const build: ClaimedBuild = { id: "b1", projectId: "p1", templateId: concept02.id, starterPrompt: concept02.starterPrompt, input: { folder: "E:\\DEMO" } };

async function setup(progressAnswer: { cancel: boolean } | "gone" = { cancel: false }, maxMinutes = 120) {
  const workDir = await mkdtemp(join(tmpdir(), "runner-"));
  const cfg: RunnerConfig = { museUrl: "http://x", token: "mr_x", skillsDir: "", workDir, claudeBin: "claude", maxMinutes };
  const client = {
    heartbeat: vi.fn(),
    claim: vi.fn(),
    progress: vi.fn(async () => progressAnswer),
    fail: vi.fn(async () => {}),
    result: vi.fn(async () => {}),
  } satisfies MuseClient;
  return { cfg, client, jobDir: join(workDir, build.id) };
}
type Run = typeof runClaude;
/** A fake Claude: reports a step, then writes muse-result.json via `write`. */
const fakeRun =
  (write?: (jobDir: string) => Promise<void>): Run =>
  async ({ cwd, onEvent }) => {
    onEvent({ step: "Cắt lời", log: ["đang làm"] });
    await write?.(cwd);
    return { exitCode: 0 };
  };

describe("runBuild", () => {
  it("uploads the video named in muse-result.json", async () => {
    const { cfg, client } = await setup();
    let video = "";
    const run = fakeRun(async (dir) => {
      video = join(dir, "v1.mp4");
      await writeFile(video, "mp4");
      await writeFile(join(dir, "muse-result.json"), JSON.stringify({ video }));
    });
    expect(await runBuild(build, { cfg, client, templates: [concept02], run })).toBe("done");
    expect(client.result).toHaveBeenCalledWith("b1", video);
    expect(client.progress).toHaveBeenCalledWith("b1", expect.objectContaining({ step: "Cắt lời" }));
    expect(client.fail).not.toHaveBeenCalled();
  });

  it("fails when there is no result file, or its video is missing", async () => {
    for (const write of [undefined, (dir: string) => writeFile(join(dir, "muse-result.json"), JSON.stringify({ video: join(dir, "khong-co.mp4") }))]) {
      const { cfg, client } = await setup();
      expect(await runBuild(build, { cfg, client, templates: [concept02], run: fakeRun(write) })).toBe("failed");
      expect(client.fail).toHaveBeenCalledWith("b1", "Máy dựng không tìm thấy video kết quả");
      expect(client.result).not.toHaveBeenCalled();
    }
  });

  it("passes on the skill's own error", async () => {
    const { cfg, client } = await setup();
    const run = fakeRun((dir) => writeFile(join(dir, "muse-result.json"), JSON.stringify({ error: "Thiếu thư mục" })));
    expect(await runBuild(build, { cfg, client, templates: [concept02], run })).toBe("failed");
    expect(client.fail).toHaveBeenCalledWith("b1", "Thiếu thư mục");
  });

  it("stops Claude when the user asks", async () => {
    const { cfg, client } = await setup({ cancel: true });
    let aborted = false;
    const run: Run = ({ signal, onEvent }) =>
      new Promise((resolve) => {
        signal.addEventListener("abort", () => {
          aborted = true;
          resolve({ exitCode: 1 });
        });
        onEvent({ step: "Cắt lời", log: [] });
      });
    expect(await runBuild(build, { cfg, client, templates: [concept02], run })).toBe("cancelled");
    expect(aborted).toBe(true);
    expect(client.fail).toHaveBeenCalled();
    expect(client.result).not.toHaveBeenCalled();
  });

  it("drops a build whose project is gone, without calling Muse again", async () => {
    const { cfg, client } = await setup("gone");
    const run: Run = ({ signal, onEvent }) =>
      new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve({ exitCode: 1 }));
        onEvent({ step: "Cắt lời", log: [] });
      });
    expect(await runBuild(build, { cfg, client, templates: [concept02], run })).toBe("gone");
    expect(client.fail).not.toHaveBeenCalled();
    expect(client.result).not.toHaveBeenCalled();
  });

  it("gives up after maxMinutes", async () => {
    const { cfg, client } = await setup({ cancel: false }, 0.001);
    const run: Run = ({ signal }) => new Promise((resolve) => signal.addEventListener("abort", () => resolve({ exitCode: 1 })));
    expect(await runBuild(build, { cfg, client, templates: [concept02], run })).toBe("failed");
    expect(client.fail).toHaveBeenCalledWith("b1", expect.stringMatching(/^Quá /));
  });
});
