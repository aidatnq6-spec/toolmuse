import "dotenv/config";
import { hostname } from "node:os";
import { runClaude } from "@/runner/claude";
import { museClient } from "@/runner/client";
import { loadRunnerConfig } from "@/runner/config";
import { machineInfo } from "@/runner/machine";
import { runBuild } from "@/runner/run-build";
import { untilOk } from "@/runner/retry";
import { scanSkills } from "@/runner/scan";

const HEARTBEAT_MS = 30_000;
const CLAIM_MS = 10_000;

/** Muse Runner: keeps the build machine's catalog fresh in Muse and runs one build at a time with Claude Code. */
async function main() {
  const cfg = loadRunnerConfig();
  const client = museClient(cfg);
  const name = process.env.RUNNER_NAME || hostname();
  let templates = await scanSkills(cfg.skillsDir);
  let busy = false;
  let stopping = false;
  let current: AbortController | null = null;

  const beat = async (startup = false) => {
    templates = await scanSkills(cfg.skillsDir);
    await client.heartbeat({ name, startup, machine: await machineInfo(cfg.claudeBin), templates });
  };
  await untilOk(() => beat(true), (e, n) => {
    if (n === 1) console.error(`[runner] chưa nối được Muse (${e.message}), thử lại mỗi 5 giây…`);
  });
  console.log(`[runner] ${name} kết nối ${cfg.museUrl}, ${templates.length} mẫu từ ${cfg.skillsDir}`);

  const hb = setInterval(() => beat().catch((e) => console.error(`[runner] heartbeat lỗi: ${(e as Error).message}`)), HEARTBEAT_MS);
  const tick = async () => {
    if (busy || stopping) return;
    busy = true;
    try {
      const b = await client.claim();
      if (b) {
        console.log(`[runner] bắt đầu ${b.id} (${b.templateId})`);
        const outcome = await runBuild(b, {
          cfg,
          client,
          templates,
          // Keep a handle on the running Claude, so stopping the runner stops it too.
          run: (args) => {
            current = new AbortController();
            args.signal.addEventListener("abort", () => current?.abort(), { once: true });
            return runClaude({ ...args, signal: current.signal }).finally(() => (current = null));
          },
        });
        console.log(`[runner] ${b.id}: ${outcome}`);
      }
    } catch (e) {
      console.error(`[runner] lỗi: ${(e as Error).message}`);
    } finally {
      busy = false;
    }
  };
  const claimLoop = setInterval(tick, CLAIM_MS);
  void tick();

  const shutdown = () => {
    stopping = true;
    clearInterval(hb);
    clearInterval(claimLoop);
    console.log("[runner] dừng");
    // Stop Claude and its children; Muse fails the unfinished build on the next start-up heartbeat.
    if (current) {
      current.abort();
      setTimeout(() => process.exit(0), 2_000);
    } else process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error(`[runner] ${(e as Error).message}`);
  process.exit(1);
});
