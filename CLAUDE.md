# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Muse: a Vietnamese-language web app that turns uploaded photos (character, product, logo, music) into a short multi-scene marketing video. Flow per project: Gemini writes a scene script → each scene gets an image → each image becomes a video clip → ffmpeg merges clips with subtitles/logo/music → Gemini writes a caption + hashtags. Users bring their own API keys (Google, optionally OpenRouter). All user-facing text, routes (`/dang-nhap`, `/du-an`, `/cai-dat`) and error messages are Vietnamese.

Design docs and decisions: `docs/superpowers/specs/`, plans in `docs/superpowers/plans/`, model-choice spike results in `docs/superpowers/spikes/`. Production deploy (Docker + Caddy + Cloudflare R2 on a VPS): `docs/deploy.md`.

## Commands

```bash
npm run dev          # Next.js web app (turbopack) on :3100 (3000 is taken by another project on this machine)
npm run worker       # background job worker (tsx src/worker/index.ts) — must run alongside dev for any generation to happen
npm run dev:s3       # local fake S3 (s3rver) on :9000, creds S3RVER/S3RVER — use when Docker/MinIO isn't available
npm run lint
npm run build
npm test                                   # all tests (vitest run)
npx vitest run tests/lib/flow.test.ts      # single file
npx vitest run -t "name of test"           # single test by name
npx prisma migrate dev --name <name>       # new migration after editing prisma/schema.prisma
```

`npm install` runs `prisma generate`; the client is generated into `src/generated/prisma` (import from `@/generated/prisma/client`).

Alternatively `docker compose -f docker-compose.dev.yml up` gives Postgres (:5432, also creates `muse_test`) + MinIO (:9000).

### Tests need a real Postgres

Tests hit a real database: default `postgresql://muse@localhost:5433/muse_test` (on this machine a private Postgres cluster in `storage-dev/pg` on port 5433), override with `TEST_DATABASE_URL`. `tests/global-setup.ts` runs `prisma migrate deploy` once per run; files run serially (`fileParallelism: false`) and use `resetDb()` from `tests/helpers/db.ts` to truncate. S3 is an in-process s3rver on :9100 (`tests/helpers/s3.ts`). `tests/setup.ts` fills in all required env vars, so no `.env` is needed for tests. Google/OpenRouter are never called in tests — the client is injected/mocked.

## Architecture

**Two processes, one codebase/image.** The Next.js app (`src/app`) only validates, writes DB rows and enqueues; the worker (`src/worker`) does every slow/external call. They communicate through Postgres only.

**Job pipeline.** `enqueue()` in `src/lib/jobs/queue.ts` creates a `Job` row *and* a pg-boss message (`muse.<type>`) carrying only `jobId`. The `Job` row is the source of truth; pg-boss is just delivery. `src/worker/runner.ts` `runJob()`:
- claims the job atomically (`queued` → `running`); `scene_video` is limited to 3 running per user via an advisory lock, otherwise returns `"deferred"` and the worker re-sends it 15 s later;
- loads the user's decrypted Google key (not needed in `MEDIA_MODE=offline`);
- dispatches to a handler registered via `registerHandler()` — handlers self-register on import, so a new handler must be added to `src/worker/registry.ts`;
- on failure: stores a user-facing message (`err.userMessage`, else a generic one) and either auto-retries (scene image/video, if the project's `autoRetry` allows and the error is retryable) or marks the domain object (scene/render/project) failed via `failJobDomain`.
- pg-boss retries are disabled (`retryLimit: 0`); users retry from the UI. `src/worker/recovery.ts` fails jobs left `running`/`queued` after crashes (on start-up and every 5 min). A daily `muse.cleanup` job deletes old media.

**Status lives on domain rows too.** `Scene.imageStatus` / `Scene.videoStatus`, `Render.status/progress`, `Project.status` are what the UI polls; handlers update them alongside the `Job`. Keep both in sync when changing a handler.

**Errors.** Throw `UserError` (`src/lib/google/errors.ts`) with a Vietnamese message for anything the user should see; `KeyError` for key problems (never include the raw Google error text — it may echo the key; use `redact()`). `isRetryable()` in runner decides what auto-retry may repeat.

**Media modes and providers** (the main branching to be aware of):
- `MEDIA_MODE` env: `google` (real calls), `mock` (scene images/videos produced locally with ffmpeg from uploaded photos via `src/lib/media/mock.ts`; script/caption still Gemini), `offline` (also template script/caption from `src/lib/project/offline.ts`, no Google call, no key required).
- Per-project `config.videoProvider`: `google` (Gemini Omni, follows `MEDIA_MODE`) or `openrouter` (Veo 3.1 Lite via `src/lib/openrouter/video.ts`, always a real call, needs the user's OpenRouter key).
- OpenRouter fallback (`src/lib/openrouter/fallback.ts`): in `MEDIA_MODE=google`, when Google refuses a scene image, scene video or Tạo Ảnh image with a quota / bad key / no credit / no model error and the user saved an OpenRouter key, the worker makes it on OpenRouter instead (images via `src/lib/openrouter/image.ts`, model `OPENROUTER_IMAGE_MODEL`) and stores `"openrouter"` in `Scene.imageVia` / `Scene.videoVia` / `GeneratedImage.via`; the UI shows "Tạo bằng OpenRouter". Blocked content, busy and network errors never fall back.
- Manual "Google Flow" workflow (`src/lib/project/flow.ts`): Muse generates a per-scene prompt, the user makes clips in Google Flow themselves and bulk-uploads them; files are matched to scenes by natural filename order.
- Model env vars (`GEMINI_TEXT_MODEL`, `GEMINI_IMAGE_MODEL`, `VIDEO_MODEL`, …) accept comma-separated fallbacks tried in order by `withModelFallback()` (`src/lib/google/fallback.ts`); 400/401/402/403 don't fall back. Veo on the Gemini API is shut down — Google video is Gemini Omni (3–15 s clips, `SCENE_SECONDS`).

**Project config** is a JSON column validated by `ProjectConfigSchema` in `src/lib/project/options.ts`, which runs `upgradeConfig()` first to migrate older (v1) shapes. Always parse configs through the schema rather than reading the raw JSON; when changing the shape, extend `upgradeConfig`. Prompt text built from the config lives in `src/lib/project/prompts.ts`.

**Env** is validated lazily by zod in `src/lib/env.ts` (accessing `env.X` parses on first use), so modules can be imported in tests before env is set.

**Storage.** S3-compatible (MinIO/s3rver in dev, Cloudflare R2 in prod), `forcePathStyle`. Keys follow `u/<userId>/p/<projectId>/...` (`projectKey()`); the browser gets presigned URLs. Replacing a scene's image/video writes a new random key and deletes the old one.

**Auth & secrets.** Own session auth (argon2 passwords, hashed session tokens in `Session`). API routes wrap handlers in `withUser()` from `src/lib/http.ts` and check ownership (`getOwnedScene`, etc.); pages use `requireUser()`. `requireApiKey` / `requireVideoKey` fail fast before enqueueing. User API keys are AES-encrypted with `MUSE_MASTER_KEY` (`src/lib/crypto.ts`) — losing that key makes all stored keys unreadable.

**Rendering.** `src/worker/handlers/render.ts` + `src/lib/media/ffmpeg.ts` / `subtitles.ts` merge clips with ASS subtitles using the bundled Be Vietnam Pro fonts in `assets/fonts`. ffmpeg/ffprobe must be on PATH (or `FFMPEG_PATH` / `FFPROBE_PATH`); the production image installs it.

**Mẫu dựng / Runner.** "Mẫu dựng" projects (`Project.buildTemplateId`, `Build` rows) are not made by the worker: a separate process, `npm run runner` (`src/runner`), runs on the build machine, reports its Claude Code skills as templates, claims builds over HTTP with a per-user token (`/api/runner/*`, `withRunner()`), runs `claude -p` headless with `bypassPermissions` and uploads the MP4 as a `Render` pending review. Builds are not pg-boss jobs. Setup and env: `docs/runner.md`.

**Template library & MCP gateway.** `Template`/`TemplateVersion` rows hold skill zips uploaded through presigned PUTs (`src/lib/library/`: shared ones by admins at `/quan-tri/mau-dung`, private ones in Cài đặt). `/api/mcp` (`src/lib/mcp/`) is a stateless MCP server authed by a per-user `McpKey` (`mc_…`, only its sha256 stored): the user's own Claude Code lists templates, downloads the zip to `~/muse-mau/<slug>/<version>`, builds locally and uploads the MP4 (`Build.source = "mcp"`, no heartbeat: `lastReportAt`; the worker fails ones past 6 h). Access is admins + a running subscription (`libraryAccess()`). Docs: `docs/mcp.md`.

**Brand Kit.** `src/lib/brand/`: `BrandKit` (primary/accent/text colours, heading/body font refs `bundled:<id>` or `upload:<BrandFont.id>`, optional logo) and `BrandFont` (user-uploaded .ttf/.otf, family read from name ID 1 because libass matches that, checked for full Vietnamese coverage). Settings live in Cài đặt › Thương hiệu; keys are under `u/<userId>/brand/` (`brandKey()`). `Project.brandKitId` (and the same on `ImageSet`): absent → the user's default kit, `null` → no kit, a kit that is not the user's → "Không tìm thấy thương hiệu". `loadBrandLook()` (worker: colours, fonts copied into the temp fonts dir, logo) and `brandHandoff()` (hint for outside builds) never throw, and with no kit the output is byte-identical to before. Kit text colour is only for text on the primary fill (post box, ad CTA); headlines over photos stay white. Mẫu dựng (runner `build.brand`, MCP `thuong_hieu`) gets the kit only as a hint in the prompt. Spec: `docs/superpowers/specs/2026-12-06-brand-kit-design.md`.

**Subscriptions.** `src/lib/billing/`: `Plan` → `Order` (code `MUSEXXXXXX`, QR via vietqr.app) → `Payment` from the SePay webhook (`/api/billing/sepay`, HMAC) or a 10-minute worker poll (`muse.billing-poll`), deduped on `(provider, providerTxId)`; a matched payment adds an `Entitlement` period after the current end (`grantDays()` locks the `User` row). Kinds: trial (7 days once, no private uploads), paid, gift; expired users keep viewing/deleting but cannot start builds. Unmatched payments wait in Quản trị › Thuê bao (`/quan-tri/thue-bao`). Setup and fake webhook: `docs/billing.md`.

**Auto-posting.** Approving a render (`/api/renders/[id]/review`) posts it to the user's TikTok / Facebook Page / YouTube through Upload-Post (`src/lib/publish/`): one `Post` row per render × platform (unique, so never twice) and one `publish` job each. The worker sends the MP4 with `Idempotency-Key = Post.id`, stores Upload-Post's `requestId` before polling, and recovery re-queues a post that already has one instead of failing it. No auto-retry; users press "Thử lại". Key in `ApiKey` (`provider "uploadpost"`), profile in `PublishSettings`. Docs: `docs/publish.md`.

**Tạo Ảnh.** Still images for posts, ads and YouTube thumbnails (`/tao-anh` form, `/anh` list, `/anh/[id]` set page), outside any project: `ImageSet` → `ImageSetAsset` (reference photos/logo) and `GeneratedImage` (3–5 per set), keys under `u/<userId>/img/<setId>/` (`imageSetKey()`), cleaned after 30 days with videos. Jobs have no `projectId` (it is optional; video handlers use `projectOf(job)`): `image_ideas` (one Gemini text call writes N distinct ideas + Vietnamese text per purpose, `src/lib/images/ideas.ts`) → one `image_gen` per image (Gemini image draws **without text**, `src/lib/google/still.ts`; mock/offline cut uploaded photos) → Muse burns the text and logo in itself with ffmpeg + ASS and the bundled fonts (`src/lib/images/overlay.ts`), so diacritics are always right. `image_text` re-runs only the overlay on the stored drawing (no Google key needed). Purpose defaults (aspects, text on/off, position) live in `src/lib/images/purposes.ts`; routes in `/api/image-sets` and `/api/images/[imageId]/{regenerate,text}`.

**UI.** The main screen is the Studio (`src/app/du-an/[id]/page.tsx` → `src/components/studio/Studio.tsx`), a client component that polls project state; step enable/disable logic is in `src/lib/project/step-state.ts`. Tailwind v4.

`spike/` holds one-off probe scripts used to choose models (run with `npx tsx spike/<file>.ts`); not part of the app.
