import { execFile, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type StreamEvent = { step?: string; log: string[]; done?: { isError: boolean } };

const STEP = /^MUSE_STEP:\s*(.+)$/;

/** One line of `claude --output-format stream-json`: text becomes log lines (MUSE_STEP: lines set the step), tool calls one line each. */
export function parseStreamLine(line: string): StreamEvent {
  let msg: { type?: string; is_error?: boolean; message?: { content?: unknown } };
  try {
    msg = JSON.parse(line);
  } catch {
    return { log: [] };
  }
  if (msg?.type === "result") return { log: [], done: { isError: msg.is_error === true } };
  if (msg?.type !== "assistant" || !Array.isArray(msg.message?.content)) return { log: [] };
  const out: StreamEvent = { log: [] };
  for (const part of msg.message.content as { type?: string; text?: string; name?: string; input?: { description?: unknown } }[]) {
    if (part.type === "text" && typeof part.text === "string") {
      for (const raw of part.text.split(/\r?\n/)) {
        const l = raw.trim();
        if (!l) continue;
        const m = STEP.exec(l);
        if (m) out.step = m[1].trim();
        else out.log.push(l);
      }
    } else if (part.type === "tool_use" && typeof part.name === "string") {
      const d = part.input?.description;
      out.log.push(typeof d === "string" && d.trim() ? `▸ ${part.name}: ${d.trim()}` : `▸ ${part.name}`);
    }
  }
  return out;
}

/**
 * The executable to start for `bin`, without a shell. On Windows npm installs `claude.cmd`, a wrapper that cannot be
 * spawned without cmd.exe (which would re-parse the user's folder and script); we look inside it for the real claude.exe.
 */
export async function resolveClaudeBin(bin: string): Promise<string> {
  if (process.platform !== "win32") return bin;
  let candidates: string[];
  if (isAbsolute(bin)) candidates = [bin];
  else {
    const { stdout } = await exec("where", [bin]).catch(() => ({ stdout: "" }));
    candidates = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }
  const exe = candidates.find((c) => /\.exe$/i.test(c));
  if (exe) return exe;
  for (const c of candidates.filter((c) => /\.(cmd|bat)$/i.test(c))) {
    const text = await readFile(c, "utf8").catch(() => "");
    const m = /%~?dp0%?\\([^"\r\n]+?\.exe)/i.exec(text);
    if (m) return join(dirname(c), m[1]);
  }
  throw new Error(`Không tìm thấy claude.exe (CLAUDE_BIN=${bin})`);
}

export type RunClaudeArgs = {
  bin?: string;
  prompt: string;
  cwd: string;
  addDirs: string[];
  signal: AbortSignal;
  onEvent: (e: StreamEvent) => void;
};

/** Kills the whole process tree: Claude starts python/ffmpeg children that would otherwise keep running. */
function killTree(pid: number | undefined) {
  if (!pid) return;
  if (process.platform === "win32") execFile("taskkill", ["/PID", String(pid), "/T", "/F"], () => {});
  else {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
}

/**
 * Runs Claude Code headless on one build. The prompt goes in on stdin, never on the command line.
 * bypassPermissions: the runner is meant only for the owner's own build machine (docs/runner.md).
 */
export async function runClaude({ bin = "claude", prompt, cwd, addDirs, signal, onEvent }: RunClaudeArgs): Promise<{ exitCode: number | null }> {
  const exe = await resolveClaudeBin(bin);
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "bypassPermissions", ...addDirs.flatMap((d) => ["--add-dir", d])];
  const child = spawn(exe, args, { cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  const onAbort = () => killTree(child.pid);
  if (signal.aborted) onAbort();
  signal.addEventListener("abort", onAbort, { once: true });

  child.stdin.on("error", () => {}); // Claude may exit before reading everything
  child.stdin.end(prompt, "utf8");
  createInterface({ input: child.stdout }).on("line", (line) => {
    const e = parseStreamLine(line);
    if (e.step || e.log.length || e.done) onEvent(e);
  });
  let errTail = "";
  child.stderr.on("data", (d: Buffer) => void (errTail = (errTail + d.toString("utf8")).slice(-2000)));

  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      signal.removeEventListener("abort", onAbort);
      if (code !== 0 && errTail.trim()) onEvent({ log: errTail.trim().split(/\r?\n/).slice(-5) });
      resolve({ exitCode: code });
    });
  });
}
