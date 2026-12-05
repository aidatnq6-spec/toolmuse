import "dotenv/config";
import { hostname } from "node:os";
import { runClaude } from "@/runner/claude";
import { museClient } from "@/runner/client";
import { loadRunnerConfig } from "@/runner/config";
import { machineInfo } from "@/runner/machine";
import { runBuild } from "@/runner/run-build";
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

  const beat = async (startup = false) => {
    templates = await scanSkills(cfg.skillsDir);
    await client.heartbeat({ name, startup, machine: await machineInfo(cfg.claudeBin), templates });
  };
  await beat(true);
  console.log(`[runner] ${name} kết nối ${cfg.museUrl}, ${templates.length} mẫu từ ${cfg.skillsDir}`);

  const hb = setInterval(() => beat().catch((e) => console.error(`[runner] heartbeat lỗi: ${(e as Error).message}`)), HEARTBEAT_MS);
  const tick = async () => {
    if (busy || stopping) return;
    busy = true;
    try {
      const b = await client.claim();
      if (b) {
        console.log(`[runner] bắt đầu ${b.id} (${b.templateId})`);
        const outcome = await runBuild(b, { cfg, client, templates, run: runClaude });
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
    // A build still running is failed by Muse on the next start-up heartbeat.
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error(`[runner] ${(e as Error).message}`);
  process.exit(1);
});
