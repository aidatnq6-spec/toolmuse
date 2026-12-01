# Muse — Spike + MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove Google's models can do the job (spike), then build the internal-test MVP of Muse: a web app where a logged-in user with their own Google AI Studio key turns character + product photos into a merged, subtitled 9:16 review video with caption and hashtags.

**Architecture:** One Next.js (App Router, TypeScript) codebase serves UI + API. A separate Node worker process (same codebase) runs long jobs from a Postgres-backed queue (pg-boss): script, scene images, Veo videos, audio, FFmpeg merge, caption. Files live in S3-compatible storage (MinIO in dev, Cloudflare R2 in prod). Everything runs under Docker Compose on one VPS.

**Tech Stack:** Node 22 LTS (in Docker; local Node 25 is fine for dev), npm, Next.js 15, TypeScript strict, Tailwind + shadcn/ui, Prisma + PostgreSQL 16, pg-boss, `@google/genai`, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, `@node-rs/argon2`, zod, sharp, FFmpeg (system binary, spawned), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-muse-design.md`

**Builder deviation from spec (builder's call, spec §15):** queue is **pg-boss on Postgres instead of Redis + BullMQ** — one less service to run, plenty for ~100 customers. Spec §5 diagram's Redis box is dropped.

## Global Constraints

- All user-facing text in Vietnamese.
- Output video 9:16 only in MVP (1080×1920 target; keep whatever resolution Veo returns, scale/pad to 1080×1920 on merge).
- MVP AI mode: **Key riêng (BYOK) only** — Google AI Studio API key. No credits, no license, no activation codes, no admin pages (spec §14 step 2).
- API keys stored only encrypted (AES-256-GCM, master key from env `MUSE_MASTER_KEY`, 32 bytes base64); UI shows last 4 chars only; keys never logged, never sent to the browser.
- Model IDs come from env (`GEMINI_TEXT_MODEL`, `GEMINI_IMAGE_MODEL`, `VEO_MODEL`, `GEMINI_TTS_MODEL`), values fixed by the spike (Task 0). Never hard-code model IDs in source.
- Inputs: up to 2 character images, up to 4 product images, at least 1 product image (spec §6 step 1).
- Fixed constraint text always sent with every image/video prompt: "Giữ nguyên nhân vật, bối cảnh, sản phẩm. Không tự ý thay đổi. Không làm biến dạng." (spec §6 step 2).
- Regions: `bac` (Miền Bắc), `nam` (Miền Nam – Sài Gòn), `tay` (Miền Tây). Speech mode: `tu_nhien` | `nguyen_van`.
- Max 3 scene-video jobs running concurrently per user (spec §7).
- Stored media auto-deleted after 30 days (spec §12).
- Subtitle font must render Vietnamese diacritics: bundle **Be Vietnam Pro** (OFL) in `assets/fonts/`.

## Review Focus

1. **Google refuses content (safety block) on one scene's image or video** → that scene shows "failed" with a Vietnamese reason and a retry button; other scenes keep going; project is not stuck. *(Tests: Task 9 step 1, Task 10 step 1)*
2. **Veo operation never finishes or poll errors** → scene marked failed after 15 minutes, never stuck in "đang tạo". *(Test: Task 10 step 1)*
3. **User's key is invalid/revoked/out of quota mid-project** → job fails with a clear Vietnamese message telling them to check the key; key value never appears in logs or error text. *(Tests: Task 4 step 1, Task 8 step 1)*
4. **Bad uploads** — non-image, >10 MB, HEIC from iPhone, 0 product images → rejected before any Google call with a Vietnamese message (HEIC: "Vui lòng chuyển ảnh sang JPG/PNG"). *(Test: Task 6 step 1)*
5. **Vietnamese diacritics** in subtitles, caption and download filename render correctly (no tofu boxes, no mangled `ư/ơ/đ`). *(Test: Task 12 step 1)*

---

### Task 0: Spike — can Google do this? (throwaway)

No tests, no commit to `src/`. Scripts live in `spike/` and are deleted after the decision.

**Files:**
- Create: `spike/package.json`, `spike/models.ts`, `spike/image.ts`, `spike/video.ts`, `spike/tts.ts`, `spike/assets/` (2 character + 2 product photos supplied by the owner)
- Create: `docs/superpowers/spikes/2026-12-01-spike-results.md`

- [ ] **Step 1:** `spike/models.ts` — list models available to the owner's AI Studio key (`ai.models.list()`); record the newest stable text, image-edit, Veo and TTS model IDs in the results doc.
- [ ] **Step 2:** `spike/image.ts` — generate 4 scenes (same character holding same product, different angles) passing character + product photos as reference parts. Save PNGs. Record: is the face recognisably the same? Is the product undistorted (logo/text)?
- [ ] **Step 3:** `spike/video.ts` — image→video with Veo from 2 of those images, prompt includes Vietnamese dialogue, once per region (Bắc / Nam / Tây), female voice. Record: max clip length allowed, generation time, whether native audio speaks Vietnamese, accent fidelity, lip-sync, price per second from Google's pricing page.
- [ ] **Step 4:** `spike/tts.ts` — same dialogue via Gemini TTS for the 3 regions, female + male. Record naturalness and accent.
- [ ] **Step 5:** Write decision in results doc: `AUDIO_MODE = veo | tts`, `SCENE_SECONDS = <n>`, chosen model IDs. **Show the owner the sample files and get their pick before Task 11.**

---

### Task 1: Scaffold, dev infrastructure, env

**Prerequisite (owner):** install Docker Desktop for Windows.

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.gitignore`, `.env.example`, `docker-compose.dev.yml` (postgres:16, minio), `src/lib/env.ts`, `tests/lib/env.test.ts`, `assets/fonts/BeVietnamPro-*.ttf`

**Interfaces:**
- Produces: `env` — typed, zod-validated object: `DATABASE_URL`, `MUSE_MASTER_KEY`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `GEMINI_TEXT_MODEL`, `GEMINI_IMAGE_MODEL`, `VEO_MODEL`, `GEMINI_TTS_MODEL`, `AUDIO_MODE` (`'veo'|'tts'`), `SCENE_SECONDS` (int), `SESSION_SECRET`. `parseEnv(raw: Record<string,string|undefined>): Env` is exported for tests.

- [ ] **Step 1:** `git init`; create Next.js app in repo root (`npx create-next-app@latest . --ts --tailwind --app --src-dir --eslint --use-npm`); add vitest; init shadcn/ui.
- [ ] **Step 2: Failing test** `tests/lib/env.test.ts`: `parseEnv` with all vars valid returns typed object (`SCENE_SECONDS` is a number); missing `MUSE_MASTER_KEY` throws; `MUSE_MASTER_KEY` not decoding to 32 bytes throws; `AUDIO_MODE='x'` throws.
- [ ] **Step 3:** Run `npx vitest run tests/lib/env.test.ts` → FAIL.
- [ ] **Step 4:** Implement `src/lib/env.ts`.
- [ ] **Step 5:** Run → PASS. `docker compose -f docker-compose.dev.yml up -d` → postgres and minio healthy; bucket `muse` created by a minio init container.
- [ ] **Step 6:** Commit `chore: scaffold Muse app and dev infrastructure`.

---

### Task 2: Database schema

**Files:**
- Create: `prisma/schema.prisma`, `src/lib/db.ts`, `tests/db/schema.test.ts`, `tests/helpers/db.ts` (resets test DB between tests)

**Interfaces:**
- Produces: Prisma models (field names are contract):
  - `User { id, email @unique, passwordHash, createdAt }`
  - `Session { id, tokenHash @unique, userId, expiresAt, createdAt }`
  - `ApiKey { id, userId @unique, ciphertext Bytes, last4, createdAt }`
  - `Project { id, userId, title, config Json, status ProjectStatus, createdAt, updatedAt }` — `ProjectStatus = draft | scripting | scripted | rendering | done`
  - `Asset { id, projectId, kind AssetKind (character|product|music), storageKey, mime, order Int }`
  - `Scene { id, projectId, index Int, description, camera, action, dialogue, imageStatus StepStatus, imageKey String?, videoStatus StepStatus, videoKey String?, audioKey String?, error String? }` — `StepStatus = idle | queued | running | done | failed`
  - `Render { id, projectId, settings Json, status StepStatus, outputKey String?, caption String?, hashtags String[], error String?, createdAt }`
  - `Job { id, userId, projectId, type JobType, sceneId String?, status StepStatus, error String?, startedAt DateTime?, finishedAt DateTime?, createdAt }` — `JobType = script | scene_image | scene_video | scene_audio | render`
  - `db` (PrismaClient singleton) from `src/lib/db.ts`.

- [ ] **Step 1: Failing test:** create user → project → 2 scenes; deleting the project cascades scenes, assets, renders, jobs; `Scene (projectId, index)` is unique.
- [ ] **Step 2:** `npx vitest run tests/db` → FAIL.
- [ ] **Step 3:** Write schema; `npx prisma migrate dev --name init`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(db): initial schema`.

---

### Task 3: Secret encryption

**Files:** Create `src/lib/crypto.ts`, `tests/lib/crypto.test.ts`

**Interfaces:**
- Produces: `encryptSecret(plain: string): Buffer` (layout `iv(12) | tag(16) | ciphertext`), `decryptSecret(blob: Buffer): string`, `last4(s: string): string`. Uses `env.MUSE_MASTER_KEY`.

- [ ] **Step 1: Failing tests:** roundtrip returns original; two encryptions of same input differ; flipping one byte makes `decryptSecret` throw; decrypting with a different master key throws; `last4('AIzaSyABCD1234')==='1234'`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement with `node:crypto` `aes-256-gcm`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: AES-GCM secret encryption`.

---

### Task 4: Auth + API-key settings

**Files:**
- Create: `src/lib/auth/password.ts`, `src/lib/auth/session.ts`, `src/lib/google/client.ts`, `src/lib/apikey.ts`, `src/app/(auth)/dang-nhap/page.tsx`, `src/app/(auth)/dang-ky/page.tsx`, `src/app/api/auth/[action]/route.ts`, `src/app/cai-dat/page.tsx`, `src/app/api/api-key/route.ts`, `src/middleware.ts`
- Test: `tests/lib/auth.test.ts`, `tests/lib/apikey.test.ts`, `tests/api/api-key.test.ts`

**Interfaces:**
- Produces:
  - `hashPassword(p: string): Promise<string>`, `verifyPassword(hash: string, p: string): Promise<boolean>` (argon2id)
  - `createSession(userId: string): Promise<string /*raw token*/>`, `getSessionUser(token: string|undefined): Promise<User|null>`, `destroySession(token: string)`; cookie name `muse_session`, httpOnly, sameSite=lax, 30-day expiry; DB stores SHA-256 of token.
  - `requireUser(): Promise<User>` (server helper; redirects to `/dang-nhap`).
  - `googleClient(apiKey: string): GoogleGenAI`
  - `validateGoogleKey(apiKey: string): Promise<{ok: true} | {ok: false; reason: 'invalid'|'quota'|'network'}>` (calls `models.list`)
  - `saveUserKey(userId, apiKey)`, `getUserKey(userId): Promise<string|null>` (decrypted, server-only), `getUserKeyLast4(userId): Promise<string|null>`
  - `class KeyError extends Error { reason }` — thrown by later Google calls; message is Vietnamese and never contains the key.

- [ ] **Step 1: Failing tests:** password roundtrip + wrong password false; expired session returns null; `POST /api/api-key` with a key that `validateGoogleKey` (mocked) rejects → 400 "API key không hợp lệ"; valid key → stored ciphertext ≠ plaintext and `GET /api/api-key` returns only `{last4}`; **Review Focus 3:** when the mocked Google call throws an error whose message contains the key, the `KeyError` message and anything passed to `console.error` (spy) do not contain the key.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. Registration open in MVP (email + password ≥ 8 chars). **Step 4:** Run → PASS.
- [ ] **Step 5:** Manual: register, log in, save key on `/cai-dat`, see `••••1234`.
- [ ] **Step 6:** Commit `feat: auth and BYOK key settings`.

---

### Task 5: Storage

**Files:** Create `src/lib/storage.ts`, `tests/lib/storage.test.ts` (integration, needs MinIO up)

**Interfaces:**
- Produces: `putObject(key: string, body: Buffer, mime: string): Promise<void>`, `getObject(key: string): Promise<Buffer>`, `signedUrl(key: string, seconds = 3600, downloadName?: string): Promise<string>`, `deleteObject(key: string)`, `listOlderThan(prefix: string, date: Date): Promise<string[]>`. Key layout: `u/<userId>/p/<projectId>/<kind>/<file>`.

- [ ] **Step 1: Failing test:** put → get returns same bytes; signed URL fetch returns 200 with same bytes; `downloadName: 'Video Tết đẹp.mp4'` sets `Content-Disposition` with RFC 5987 UTF-8 filename (Review Focus 5); delete → get throws.
- [ ] **Step 2:** FAIL. **Step 3:** Implement with `forcePathStyle: true`. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: S3-compatible storage`.

---

### Task 6: Project options, templates, uploads

**Files:**
- Create: `src/lib/project/options.ts`, `config/templates.json`, `src/lib/project/upload.ts`, `src/app/api/projects/route.ts` (POST create, GET list), `src/app/api/projects/[id]/assets/route.ts`
- Test: `tests/lib/options.test.ts`, `tests/lib/upload.test.ts`

**Interfaces:**
- Produces:
  - `ProjectConfigSchema` (zod) and `type ProjectConfig = { templateId: string; faceMode: 'lo_mat'|'pov'; visualStyle: string; mood: string; idea: string; productName: string; dialogue: boolean; region: 'bac'|'nam'|'tay'; voice: 'nu'|'nam'; speechRate: 0.8|1|1.2|1.4; speechMode: 'tu_nhien'|'nguyen_van'; verbatimScript?: string; sceneCount: number /*1..12*/ }`. `nguyen_van` requires non-empty `verbatimScript`.
  - `templates.json` entries `{ id, name, description, scriptGuidance }`: `review`, `dap_hop`, `truoc_sau`, `ke_chuyen`, `pov_dung_thu` (spec §6). Option labels for `visualStyle` (Vlog thực tế, Studio, Ngoài trời, Cinematic) and `mood` (Vui tươi năng lượng, Nhẹ nhàng, Chuyên gia) exported as `VISUAL_STYLES`, `MOODS`.
  - `validateUpload(file: {name: string; mime: string; size: number; bytes: Buffer}): {ok: true; mime: string} | {ok: false; message: string}` — accepts JPEG/PNG/WebP sniffed from bytes (not the name), ≤ 10 MB; normalises to JPEG ≤ 2048px via sharp before storing. Music uploads (`kind: 'music'`, one per project, MVP has no music library): MP3/M4A/WAV sniffed from bytes, ≤ 15 MB.
  - `estimateGoogleCost(config): { seconds: number; note: string }` — total video seconds = `sceneCount * env.SCENE_SECONDS` (shown before running, spec §6).

- [ ] **Step 1: Failing tests:** schema rejects `sceneCount: 0` and `13`; `nguyen_van` without script rejected; **Review Focus 4:** PDF bytes renamed `.jpg` rejected; 11 MB PNG rejected; HEIC bytes rejected with "Vui lòng chuyển ảnh sang JPG/PNG"; asset route rejects a 3rd character image and project start with 0 product images ("Cần ít nhất 1 ảnh sản phẩm").
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: project config, templates, uploads`.

---

### Task 7: Job queue + worker

**Files:**
- Create: `src/lib/jobs/queue.ts`, `src/worker/index.ts`, `src/worker/registry.ts`
- Test: `tests/worker/queue.test.ts`

**Interfaces:**
- Produces:
  - `enqueue(input: { userId; projectId; type: JobType; sceneId?: string }): Promise<string /*jobId*/>` — creates `Job` row (`queued`) and pg-boss message on queue `muse.<type>`.
  - `registerHandler(type: JobType, fn: (job: Job, ctx: { apiKey: string }) => Promise<void>)`; the runner loads the user's key via `getUserKey`, sets `running`/`startedAt`, then `done` or `failed` with `error` (Vietnamese, from `err.userMessage ?? 'Lỗi không xác định, vui lòng thử lại'`), `finishedAt`. No pg-boss retries (user retries manually).
  - Per-user concurrency: `scene_video` jobs for one user beyond 3 running stay `queued` until a slot frees.
  - Worker entry `npm run worker` → `tsx src/worker/index.ts`.

- [ ] **Step 1: Failing tests:** handler success → job `done`; handler throws `{userMessage:'X'}` → job `failed` with error `'X'`; user with no saved key → job `failed` "Bạn chưa nhập API key"; 5 `scene_video` jobs for one user → at most 3 `running` at once.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: pg-boss job queue and worker`.

---

### Task 8: Script generation

**Files:** Create `src/lib/google/script.ts`, `src/lib/project/prompts.ts`, `src/worker/handlers/script.ts`, `src/app/api/projects/[id]/script/route.ts` (POST start, PUT edit scenes) · Test `tests/lib/script.test.ts`, `tests/lib/prompts.test.ts`

**Interfaces:**
- Consumes: `ProjectConfig`, templates, `googleClient`, `enqueue`.
- Produces:
  - `buildScriptPrompt(config: ProjectConfig, template: Template): string`
  - `type ScriptScene = { description: string; camera: string; action: string; dialogue: string }`
  - `generateScript(ai: GoogleGenAI, config, template, refs: {mime: string; data: Buffer}[]): Promise<ScriptScene[]>` — uses `responseMimeType: 'application/json'` + `responseSchema`; dialogue written to fit `env.SCENE_SECONDS` per scene; empty dialogue when `config.dialogue === false`.
  - Handler writes `Scene` rows (replacing old ones), project → `scripted`. PUT lets the user edit `description/camera/action/dialogue` per scene; editing a scene resets that scene's `imageStatus`/`videoStatus` to `idle`.
  - `mapGoogleError(err: unknown): Error & { userMessage: string }` — 400/401/403 API key → "API key không hợp lệ hoặc đã bị thu hồi, vui lòng kiểm tra ở Cài đặt"; 429 → "Hết hạn mức Google, thử lại sau ít phút"; safety block → "Google từ chối nội dung cảnh này, hãy sửa mô tả"; never includes the key. Shared by Tasks 9–13.

- [ ] **Step 1: Failing tests:** prompt for `region:'nam'` contains "giọng miền Nam (Sài Gòn)"; prompt contains the fixed constraint sentence; `nguyen_van` prompt contains the verbatim script and instruction to split it, not rewrite it; `generateScript` with mocked response of 3 scenes when `sceneCount: 4` throws `userMessage` "Kịch bản lỗi, vui lòng lập lại"; mocked 401 → `mapGoogleError` message as above (Review Focus 3).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: script generation`.

---

### Task 9: Scene images

**Files:** Create `src/lib/google/image.ts`, `src/worker/handlers/scene-image.ts`, `src/app/api/projects/[id]/scenes/images/route.ts` (POST all), `src/app/api/scenes/[sceneId]/image/route.ts` (POST regenerate) · Test `tests/lib/image.test.ts`, `tests/worker/scene-image.test.ts`

**Interfaces:**
- Produces: `generateSceneImage(ai, refs: {character: Buffer[]; product: Buffer[]}, scene: ScriptScene, config: ProjectConfig): Promise<Buffer /*PNG*/>` — prompt = scene description + camera + visual style + mood + face mode + fixed constraint text, 9:16. Handler stores at `.../scenes/<index>/image.png`, sets `imageStatus`, clears `videoStatus` to `idle`.

- [ ] **Step 1: Failing tests:** mocked response with inline image → buffer returned; **Review Focus 1:** mocked safety-blocked response for scene 2 of 3 → scene 2 `failed` with "Google từ chối nội dung cảnh này, hãy sửa mô tả", scenes 1 and 3 `done`; response with no image part → `failed` "Không tạo được ảnh, vui lòng thử lại".
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: scene image generation`.

---

### Task 10: Scene videos (Veo)

**Files:** Create `src/lib/google/video.ts`, `src/worker/handlers/scene-video.ts`, `src/app/api/projects/[id]/scenes/videos/route.ts`, `src/app/api/scenes/[sceneId]/video/route.ts` · Test `tests/lib/video.test.ts`

**Interfaces:**
- Produces: `generateSceneVideo(ai, image: Buffer, scene: ScriptScene, config: ProjectConfig, opts?: { pollMs?: number; timeoutMs?: number }): Promise<Buffer /*mp4*/>` — starts `models.generateVideos` with the approved image, polls `operations.getVideosOperation` every `pollMs` (default 10 000), aborts at `timeoutMs` (default 900 000 = 15 min). When `env.AUDIO_MODE==='veo'`, prompt includes dialogue + region/voice/rate; when `'tts'`, prompt asks for no speech. Only runs if scene `imageStatus === 'done'`.

- [ ] **Step 1: Failing tests (fake timers):** operation done on 3rd poll → returns bytes; **Review Focus 2:** never-done operation with `timeoutMs: 1000, pollMs: 100` → throws `userMessage` "Tạo video quá lâu, vui lòng thử lại"; poll throwing a network error 3 times in a row → fails (not hangs); **Review Focus 1:** operation result with filtered/blocked video → "Google từ chối nội dung cảnh này, hãy sửa mô tả"; video job for scene with `imageStatus:'idle'` rejected by route with 409.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: Veo scene video generation`.

---

### Task 11: Voice-over (only if spike chose `AUDIO_MODE=tts`)

Skip entirely if the spike chose `veo`.

**Files:** Create `src/lib/google/tts.ts`, `src/worker/handlers/scene-audio.ts` · Test `tests/lib/tts.test.ts`

**Interfaces:**
- Produces: `synthesizeDialogue(ai, text: string, voice: {region; gender; rate}): Promise<Buffer /*wav*/>`; handler stores `.../scenes/<index>/audio.wav`, sets `Scene.audioKey`. Audio job is enqueued with the video job; render (Task 12) requires both.

- [ ] **Step 1: Failing tests:** style instruction for `{region:'tay', gender:'nu'}` contains "giọng nữ miền Tây"; returned PCM is wrapped as valid WAV (RIFF header, 24 kHz mono); empty dialogue → no Google call, `audioKey` null.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: Gemini TTS voice-over`.

---

### Task 12: Merge — subtitles, music, FFmpeg

**Files:** Create `src/lib/media/subtitles.ts`, `src/lib/media/ffmpeg.ts`, `src/worker/handlers/render.ts`, `src/app/api/projects/[id]/render/route.ts` · Test `tests/lib/subtitles.test.ts`, `tests/lib/ffmpeg.test.ts` (integration, uses local ffmpeg and `lavfi` test sources)

**Interfaces:**
- Produces:
  - `type RenderSettings = { subtitles: boolean; fontSize: 'nho'|'vua'|'lon'; position: 'duoi'|'giua'; musicAssetId?: string; musicVolume: number /*0..1, default 0.15*/; speed: 1|1.1|1.25 }`
  - `buildAss(scenes: {dialogue: string; durationSec: number}[], settings): string` — splits each scene's dialogue into lines of ≤ 42 chars at word boundaries; each line's time share is proportional to its character count within the scene (spec §6, builder's call); font `Be Vietnam Pro`.
  - `runFfmpeg(args: string[]): Promise<void>` (spawn, rejects with stderr tail).
  - `mergeScenes(input: { clips: string[]; audio?: (string|null)[]; assPath?: string; musicPath?: string; settings: RenderSettings; out: string }): Promise<void>` — normalise each clip to 1080×1920/30fps (scale+pad), mux TTS audio if present, concat, burn ASS with `fontsdir=assets/fonts`, mix music under voice, apply speed (`setpts` + `atempo`).
  - Handler downloads files to a temp dir, merges, uploads `.../renders/<renderId>.mp4`, deletes temp dir, enqueues caption (Task 13 runs inside the same handler after merge).

- [ ] **Step 1: Failing tests:** `buildAss` for a 10 s scene with two 20-char lines → events `0:00:00.00–0:00:05.00` and `0:00:05.00–0:00:10.00`; text `"Đẹp quá trời luôn á, ưng dữ!"` preserved byte-exact in output (Review Focus 5); `mergeScenes` with two 2-second lavfi clips + music → output exists, `ffprobe` duration ≈ 4 s (±0.2), size 1080×1920, has one audio stream; **Review Focus 5:** render a frame with the Vietnamese line and assert ffmpeg stderr has no "Glyph not found"/font fallback warning.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: FFmpeg merge with subtitles and music`.

---

### Task 13: Caption + hashtags

**Files:** Create `src/lib/google/caption.ts` · Test `tests/lib/caption.test.ts`

**Interfaces:**
- Produces: `generateCaption(ai, config: ProjectConfig, scenes: ScriptScene[]): Promise<{ caption: string; hashtags: string[] }>` — JSON schema output; caption ≤ 300 chars, Vietnamese, includes product name; 5–10 hashtags, each normalised to start with `#`, no spaces, deduplicated. Stored on `Render`. Caption failure does not fail the render (render `done`, caption empty, UI shows "Tạo lại caption").

- [ ] **Step 1: Failing tests:** mocked `["tet", "#Tet", "trang tri tet"]` → `["#tet", "#trangtritet"]` (case-insensitive dedupe, spaces removed); caption > 300 chars truncated at word boundary; mocked failure → render still `done`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: caption and hashtags`.

---

### Task 14: Wizard UI + status API

**Files:**
- Create: `src/app/page.tsx` (redirect), `src/app/du-an/page.tsx` (list), `src/app/du-an/moi/page.tsx`, `src/app/du-an/[id]/page.tsx` (wizard shell), `src/components/wizard/StepInputs.tsx`, `StepConfig.tsx`, `StepScript.tsx`, `StepScenes.tsx`, `StepRender.tsx`, `src/app/api/projects/[id]/route.ts` (GET full status)
- Test: `tests/api/project-status.test.ts`

**Interfaces:**
- Consumes: all routes from Tasks 6–13.
- Produces: `GET /api/projects/[id]` → `{ project, assets: {id, kind, url}[], scenes: {id, index, description, camera, action, dialogue, imageStatus, imageUrl?, videoStatus, videoUrl?, error?}[], renders: {...}[], costEstimate }` with signed URLs; 404 for another user's project. UI polls every 3 s while any status is `queued|running`.
- Screens follow spec §6 steps 1–6 in order: inputs (6 upload slots, first 2 labelled "Nhân vật"), config (all fields + cost estimate), script (editable scene cards, "Lập kịch bản"), scenes grid (image + "Tạo lại", "Tạo ảnh tất cả cảnh", then "Tạo video tất cả cảnh", per-scene video + "Tạo lại", red error text on failure), render (settings, "Ghép phim", player, caption + hashtags with "Sao chép", "Tải video"). All screens usable on a 375 px-wide phone. Footer note: "Hãy gắn nhãn nội dung AI khi đăng TikTok. Không dùng hình người thật khi chưa được phép." (spec §6).

- [ ] **Step 1: Failing tests:** owner gets full status with signed URLs; other user gets 404; unauthenticated gets 401.
- [ ] **Step 2:** FAIL. **Step 3:** Implement API, then screens. **Step 4:** PASS.
- [ ] **Step 5:** Manual end-to-end with the owner's key (use `superpowers:verification-before-completion` / the `run` skill): 4-scene review video from the spike assets reaches a downloadable mp4 with subtitles and caption.
- [ ] **Step 6:** Commit `feat: video wizard UI`.

---

### Task 15: "Video của tôi" + 30-day cleanup

**Files:** Create `src/app/video/page.tsx`, `src/worker/handlers/cleanup.ts` · Test `tests/worker/cleanup.test.ts`

**Interfaces:**
- Produces: page lists the user's `done` renders (thumbnail via first frame, created date, "Còn N ngày trước khi tự xóa", download, copy caption). `cleanupOldMedia(now: Date): Promise<{deleted: number}>` scheduled daily 03:00 Asia/Ho_Chi_Minh via pg-boss `schedule`; deletes storage objects and nulls keys for projects whose `updatedAt` < now − 30 days; marks renders `expired` in UI.

- [ ] **Step 1: Failing tests:** project updated 31 days ago → objects deleted, keys null; 29 days ago → untouched; days-left label for a 25-day-old render = "Còn 5 ngày".
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: my videos page and 30-day cleanup`.

---

### Task 16: Production deploy

**Files:** Create `Dockerfile` (multi-stage; runtime image includes ffmpeg + `assets/fonts`), `docker-compose.prod.yml` (web, worker, postgres, caddy), `Caddyfile`, `scripts/deploy.sh`, `scripts/backup-db.sh`, `docs/deploy.md`

- [ ] **Step 1:** `docker build .` succeeds; `docker compose -f docker-compose.prod.yml up` locally (with MinIO standing in for R2) → `/dang-nhap` loads, worker logs "ready".
- [ ] **Step 2:** `backup-db.sh` produces a gzip `pg_dump` and keeps 14 days; documented cron line.
- [ ] **Step 3:** `docs/deploy.md` (Vietnamese): VPS 4 vCPU/8 GB, domain → Caddy auto-HTTPS, R2 bucket + keys, generating `MUSE_MASTER_KEY`, running migrations, updating.
- [ ] **Step 4:** Commit `chore: production Docker deploy`.

---

## Not in this plan (spec §14 phase 3–4)
Credit mode + ledger + owner key pool + fair queue, license + activation codes, 2-session limit, admin pages, password reset email, terms page, QR payments, character library, music library, 16:9, reseller accounts. Each gets its own plan after the MVP is tested.
