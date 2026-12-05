// Spike: drive the whole Muse flow through the HTTP API as the owner's account (local test). Never prints the key.
import "dotenv/config";
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { db } from "@/lib/db";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";

const BASE = "http://localhost:3100";
const EMAIL = process.argv[2] ?? "quyenvanrric@gmail.com";

const character = () =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
    <rect width="900" height="1200" fill="#f6e7d8"/><rect y="820" width="900" height="380" fill="#c98b5a"/>
    <circle cx="450" cy="360" r="150" fill="#f1c9a5"/><path d="M290 330 Q450 120 610 330 Q600 200 450 180 Q300 200 290 330Z" fill="#2b1b12"/>
    <circle cx="400" cy="360" r="14" fill="#2b1b12"/><circle cx="500" cy="360" r="14" fill="#2b1b12"/>
    <path d="M395 430 Q450 470 505 430" stroke="#a33" stroke-width="10" fill="none"/>
    <path d="M250 1200 L300 600 Q450 520 600 600 L650 1200Z" fill="#d62f4b"/>
    <text x="450" y="1120" font-size="60" text-anchor="middle" font-family="Arial" fill="#fff">Nhân vật thử</text></svg>`)).png().toBuffer();

const product = () =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000">
    <rect width="1000" height="1000" fill="#fff3e0"/>
    <ellipse cx="500" cy="560" rx="260" ry="190" fill="#fafafa" stroke="#ddd" stroke-width="8"/>
    <circle cx="700" cy="420" r="110" fill="#fafafa" stroke="#ddd" stroke-width="8"/>
    <path d="M660 320 Q620 220 700 230" stroke="#e0a800" stroke-width="22" fill="none"/>
    <path d="M740 320 Q790 220 720 230" stroke="#e0a800" stroke-width="22" fill="none"/>
    <circle cx="730" cy="420" r="12" fill="#333"/>
    <rect x="380" y="560" width="120" height="80" rx="10" fill="#e0a800"/><text x="440" y="615" font-size="44" text-anchor="middle" fill="#b00" font-family="Arial">PHÚC</text>
    <text x="500" y="900" font-size="64" text-anchor="middle" font-family="Arial" fill="#b00">Dê nỉ nhung Tết</text></svg>`)).png().toBuffer();

/** The bits of GET /api/projects/[id] this script reads. */
type SceneStatus = { id: string; index: number; title: string; dialogue: string; imageStatus: string; videoStatus: string; error: string | null };
type RenderStatus = { status: string; error: string | null; downloadUrl: string; caption: string | null; hashtags: string[] };
type ProjectStatus = {
  project: { globalStyle: string | null };
  scriptJob: { status: string; error: string | null } | null;
  scenes: SceneStatus[];
  renders: RenderStatus[];
};

async function main() {
  const user = await db.user.findUniqueOrThrow({ where: { email: EMAIL } });
  const cookie = `${SESSION_COOKIE}=${await createSession(user.id)}`;
  const call = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(BASE + path, { ...init, headers: { cookie, ...(init.headers ?? {}) } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${path} → ${res.status} ${JSON.stringify(body)}`);
    return body;
  };
  const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const status = (id: string): Promise<ProjectStatus> => call(`/api/projects/${id}`);
  const waitFor = async (id: string, label: string, done: (s: ProjectStatus) => boolean, maxSec = 240) => {
    const t0 = Date.now();
    for (;;) {
      const s = await status(id);
      if (done(s)) { console.log(`✓ ${label} (${Math.round((Date.now() - t0) / 1000)} s)`); return s; }
      if (Date.now() - t0 > maxSec * 1000) throw new Error(`timeout: ${label}\n${JSON.stringify(s).slice(0, 800)}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  };

  const { id } = await call("/api/projects", json("POST", { title: "Video thử – Dê nỉ nhung Tết" }));
  console.log("project", id);
  for (const [kind, bytes] of [["character", await character()], ["product", await product()]] as const) {
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", new File([new Uint8Array(bytes)], `${kind}.png`));
    await call(`/api/projects/${id}/assets`, { method: "POST", body: form });
  }
  console.log("✓ uploaded character + product");

  // Studio autosave first (partial), then the full config like step ①.
  await call(`/api/projects/${id}/config?draft=1`, json("PUT", { productName: "Dê nỉ nhung trang trí Tết sừng vàng", sceneCount: 3 }));
  await call(`/api/projects/${id}/config`, json("PUT", {
    templateId: "review", faceMode: "lo_mat", visualStyle: "Vlog thực tế", mood: "Vui tươi, năng lượng",
    idea: "Nhân vật review con dê nỉ trang trí Tết trong phòng khách", productName: "Dê nỉ nhung trang trí Tết sừng vàng",
    dialogue: true, region: "nam", voice: "nu", speechRate: 1.2, speechMode: "tu_nhien", sceneCount: 3,
    voicePreset: "nam-nu-tre", hook: "cau_hoi", aspectRatio: "9:16", autoRetry: 1,
  }));
  console.log("✓ config saved");

  await call(`/api/projects/${id}/script`, { method: "POST" });
  const s1 = await waitFor(id, "script", (s) => s.scenes.length > 0 || s.scriptJob?.status === "failed");
  if (!s1.scenes.length) throw new Error("script failed: " + s1.scriptJob?.error);
  console.log(`  phong cách chung: ${s1.project.globalStyle}`);
  for (const sc of s1.scenes) console.log(`  cảnh ${sc.index + 1} [${sc.title}]: ${sc.dialogue}`);
  await call(`/api/scenes/${s1.scenes[1].id}`, json("PATCH", { muteOnMerge: true }));
  const logoForm = new FormData();
  logoForm.set("kind", "logo");
  logoForm.set("file", new File([new Uint8Array(await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="140"><rect width="400" height="140" rx="24" fill="#facc15"/><text x="200" y="92" font-size="64" text-anchor="middle" font-family="Arial" font-weight="700" fill="#111">SHOP</text></svg>')).png().toBuffer())], "logo.png"));
  const logo = await call(`/api/projects/${id}/assets`, { method: "POST", body: logoForm });
  console.log("✓ style, titles, mute flag, logo");

  await call(`/api/projects/${id}/scenes/images`, { method: "POST" });
  await waitFor(id, "scene images", (s) => s.scenes.every((x) => x.imageStatus === "done" || x.imageStatus === "failed"));
  await call(`/api/projects/${id}/scenes/videos`, { method: "POST" });
  const s2 = await waitFor(id, "scene videos", (s) => s.scenes.every((x) => x.videoStatus === "done" || x.videoStatus === "failed"));
  const failed = s2.scenes.filter((x) => x.videoStatus !== "done");
  if (failed.length) throw new Error("scene failures: " + JSON.stringify(failed.map((x) => x.error)));

  await call(`/api/projects/${id}/render`, json("POST", { subtitles: true, subtitleStyle: "tiktok", fontSize: "vua", position: "duoi", speed: 1, ctaEnd: true, ctaText: "Bấm giỏ hàng mua ngay", logoAssetId: logo.id, trimSilence: true }));
  const s3 = await waitFor(id, "render", (s) => s.renders[0] && ["done", "failed"].includes(s.renders[0].status));
  const r = s3.renders[0];
  if (r.status !== "done") throw new Error("render failed: " + r.error);
  const mp4 = Buffer.from(await (await fetch(r.downloadUrl)).arrayBuffer());
  writeFileSync("spike/out/e2e.mp4", mp4);
  console.log(`✓ video ${(mp4.length / 1024 / 1024).toFixed(1)} MB → spike/out/e2e.mp4`);
  console.log("caption:", r.caption);
  console.log("hashtags:", r.hashtags.join(" "));
  console.log(`open: ${BASE}/du-an/${id}`);
}
main().then(() => process.exit(0), (e) => { console.error("FAILED:", String(e?.message ?? e).slice(0, 1200)); process.exit(1); });
