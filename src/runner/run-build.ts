import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { TemplateInfo } from "@/lib/build/catalog";
import { CANCELLED } from "@/lib/build/status";
import type { runClaude } from "@/runner/claude";
import type { ClaimedBuild, MuseClient } from "@/runner/client";
import type { RunnerConfig } from "@/runner/config";
import { buildPrompt, RESULT_FILE } from "@/runner/prompt";

export type BuildOutcome = "done" | "failed" | "cancelled" | "gone";
export type RunBuildDeps = { cfg: RunnerConfig; client: MuseClient; templates: TemplateInfo[]; run: typeof runClaude };

/** Progress goes to Muse at most this often, and at once when the step changes. Also how often cancel is checked. */
const PROGRESS_MS = 5_000;
const NO_RESULT = "Máy dựng không tìm thấy video kết quả";

async function readResult(jobDir: string): Promise<{ video: string } | { error: string } | null> {
  try {
    const r = JSON.parse(await readFile(join(jobDir, RESULT_FILE), "utf8")) as { video?: unknown; error?: unknown };
    if (typeof r.error === "string" && r.error.trim()) return { error: r.error.trim() };
    if (typeof r.video === "string" && r.video.trim()) {
      const video = isAbsolute(r.video) ? r.video : join(jobDir, r.video);
      if ((await stat(video)).isFile()) return { video };
    }
  } catch {
    /* missing or unreadable */
  }
  return null;
}

/** Runs one claimed build to the end and tells Muse how it went. */
export async function runBuild(b: ClaimedBuild, { cfg, client, templates, run }: RunBuildDeps): Promise<BuildOutcome> {
  const template = templates.find((t) => t.id === b.templateId);
  if (!template) {
    await client.fail(b.id, "Mẫu không còn trên máy dựng");
    return "failed";
  }
  const jobDir = join(cfg.workDir, b.id);
  await rm(jobDir, { recursive: true, force: true });
  await mkdir(jobDir, { recursive: true });

  const ctrl = new AbortController();
  let stopped: "cancelled" | "gone" | "timeout" | null = null;
  const stop = (why: NonNullable<typeof stopped>) => {
    if (stopped) return;
    stopped = why;
    ctrl.abort();
  };

  let step: string | undefined;
  let stepChanged = false;
  let pending: string[] = [];
  let lastSent = 0;
  let sending = Promise.resolve();
  const send = () => {
    const body = { ...(stepChanged ? { step } : {}), log: pending };
    pending = [];
    stepChanged = false;
    lastSent = Date.now();
    sending = sending.then(async () => {
      if (stopped === "gone") return;
      try {
        const r = await client.progress(b.id, body);
        if (r === "gone") stop("gone");
        else if (r.cancel) stop("cancelled");
      } catch (e) {
        console.error(`[runner] không báo được tiến độ: ${(e as Error).message}`);
      }
    });
  };
  const onEvent = (e: { step?: string; log: string[] }) => {
    pending.push(...e.log);
    if (e.step && e.step !== step) {
      step = e.step;
      stepChanged = true;
    }
    if (stepChanged || Date.now() - lastSent >= PROGRESS_MS) send();
  };
  const ticker = setInterval(send, PROGRESS_MS); // also checks for cancel while Claude is quiet
  const timer = setTimeout(() => stop("timeout"), cfg.maxMinutes * 60_000);

  let crashed: string | null = null;
  try {
    const addDirs = [jobDir, ...(b.input.folder ? [b.input.folder] : [])];
    await run({ bin: cfg.claudeBin, prompt: buildPrompt(b, template.input, jobDir), cwd: jobDir, addDirs, signal: ctrl.signal, onEvent });
  } catch (e) {
    crashed = `Không chạy được Claude Code: ${(e as Error).message}`.slice(0, 300);
  } finally {
    clearInterval(ticker);
    clearTimeout(timer);
  }
  if (pending.length || stepChanged) send();
  await sending;

  // TS cannot see the callbacks above assigning `stopped`.
  const why = stopped as typeof stopped;
  if (why === "gone") return "gone";
  if (why === "cancelled") {
    await client.fail(b.id, CANCELLED);
    return "cancelled";
  }
  if (why === "timeout") {
    await client.fail(b.id, `Quá ${cfg.maxMinutes} phút mà chưa xong, máy dựng đã dừng`);
    return "failed";
  }
  if (crashed) {
    await client.fail(b.id, crashed);
    return "failed";
  }
  const result = await readResult(jobDir);
  if (!result) {
    await client.fail(b.id, NO_RESULT);
    return "failed";
  }
  if ("error" in result) {
    await client.fail(b.id, result.error);
    return "failed";
  }
  try {
    await client.result(b.id, result.video);
  } catch (e) {
    console.error(`[runner] không gửi được video: ${(e as Error).message}`);
    await client.fail(b.id, "Không gửi được video về Muse");
    return "failed";
  }
  return "done";
}
