import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export type RunnerConfig = {
  museUrl: string;
  token: string;
  skillsDir: string;
  workDir: string;
  claudeBin: string;
  maxMinutes: number;
};

const schema = z.object({
  MUSE_URL: z.string().url().default("http://localhost:3100"),
  MUSE_RUNNER_TOKEN: z.string().regex(/^mr_[A-Za-z0-9_-]{43}$/, "MUSE_RUNNER_TOKEN: dán mã kết nối từ Cài đặt › Máy dựng"),
  SKILLS_DIR: z.string().min(1).default(join(homedir(), ".claude", "skills")),
  RUNNER_WORK_DIR: z.string().min(1).default(join(homedir(), "muse-runner")),
  CLAUDE_BIN: z.string().min(1).default("claude"),
  RUNNER_MAX_MINUTES: z.coerce.number().positive().default(120),
});

/** Runner settings from the environment (.env). Separate from the web app's env: the runner needs no database or S3. */
export function loadRunnerConfig(env: NodeJS.ProcessEnv = process.env): RunnerConfig {
  const r = schema.safeParse(env);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join("; "));
  const e = r.data;
  return { museUrl: e.MUSE_URL.replace(/\/$/, ""), token: e.MUSE_RUNNER_TOKEN, skillsDir: e.SKILLS_DIR, workDir: e.RUNNER_WORK_DIR, claudeBin: e.CLAUDE_BIN, maxMinutes: e.RUNNER_MAX_MINUTES };
}
