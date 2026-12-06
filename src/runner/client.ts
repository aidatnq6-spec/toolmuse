import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import type { TemplateInfo } from "@/lib/build/catalog";
import type { BrandHandoff } from "@/lib/brand/handoff-text";
import type { RunnerConfig } from "@/runner/config";

export type ClaimedBuild = {
  id: string;
  projectId: string;
  templateId: string;
  starterPrompt: string;
  input: { folder?: string; script?: string; note?: string };
  /** The project's brand kit as a hint; absent from older Muse servers. */
  brand?: BrandHandoff | null;
};

export type Machine = { claude: boolean; gpu: string | null; resolveRunning: boolean };
export type HeartbeatBody = { name: string; startup?: boolean; machine: Machine; templates: TemplateInfo[] };

export type MuseClient = {
  heartbeat(body: HeartbeatBody): Promise<void>;
  claim(): Promise<ClaimedBuild | null>;
  /** "gone": Muse no longer knows this build (project deleted): drop it. */
  progress(buildId: string, body: { step?: string; log?: string[] }): Promise<{ cancel: boolean } | "gone">;
  fail(buildId: string, error: string): Promise<void>;
  result(buildId: string, videoPath: string): Promise<void>;
};

/** Talks to Muse with the machine's connection code. Never logs the code. */
export function museClient(cfg: Pick<RunnerConfig, "museUrl" | "token">, fetchImpl: typeof fetch = fetch): MuseClient {
  const call = async (path: string, body?: BodyInit, json = true) => {
    const res = await fetchImpl(`${cfg.museUrl}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.token}`, ...(json ? { "content-type": "application/json" } : {}) },
      body,
    });
    if (res.status >= 500 || res.status === 401 || res.status === 400) {
      const text = await res.text().catch(() => "");
      throw new Error(`Muse ${path} → ${res.status} ${text.slice(0, 200)}`);
    }
    return res;
  };
  return {
    async heartbeat(body) {
      await call("/api/runner/heartbeat", JSON.stringify(body));
    },
    async claim() {
      const res = await call("/api/runner/claim");
      return res.status === 200 ? ((await res.json()) as { build: ClaimedBuild }).build : null;
    },
    async progress(buildId, body) {
      const res = await call(`/api/runner/builds/${buildId}/progress`, JSON.stringify(body));
      return res.status === 404 ? "gone" : ((await res.json()) as { cancel: boolean });
    },
    async fail(buildId, error) {
      await call(`/api/runner/builds/${buildId}/fail`, JSON.stringify({ error: error.slice(0, 1000) }));
    },
    async result(buildId, videoPath) {
      const form = new FormData();
      form.set("video", new File([new Uint8Array(await readFile(videoPath))], basename(videoPath), { type: "video/mp4" }));
      const res = await call(`/api/runner/builds/${buildId}/result`, form, false);
      if (!res.ok) throw new Error(`Muse không nhận video (${res.status})`);
    },
  };
}
