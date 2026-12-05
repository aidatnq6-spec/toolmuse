import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolveClaudeBin } from "@/runner/claude";
import type { Machine } from "@/runner/client";

const exec = promisify(execFile);
const run = (file: string, args: string[]) => exec(file, args, { timeout: 15_000, windowsHide: true }).then((r) => r.stdout, () => null);

/** What the build machine can do right now: Claude Code installed, NVIDIA card, DaVinci Resolve open. */
export async function machineInfo(claudeBin: string): Promise<Machine> {
  const claudeExe = await resolveClaudeBin(claudeBin).catch(() => null);
  const [version, gpu, tasks] = await Promise.all([
    claudeExe ? run(claudeExe, ["--version"]) : null,
    run("nvidia-smi", ["--query-gpu=name", "--format=csv,noheader"]),
    process.platform === "win32" ? run("tasklist", ["/FI", "IMAGENAME eq Resolve.exe", "/NH"]) : run("pgrep", ["-x", "resolve"]),
  ]);
  return {
    claude: !!version?.trim(),
    gpu: gpu?.split(/\r?\n/)[0]?.trim() || null,
    resolveRunning: process.platform === "win32" ? /resolve\.exe/i.test(tasks ?? "") : !!tasks?.trim(),
  };
}
