# Tự động đăng kênh — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Approving a finished render posts it (video + caption + hashtags) to the user's TikTok, Facebook Page and YouTube through Upload-Post, with per-platform status and retry in the Studio.

**Architecture:** Approval creates one `Post` row per connected platform (unique per render × platform) and enqueues a `publish` job per post. The worker sends the MP4 as a file to Upload-Post (async, idempotency key = post id), stores the `request_id`, then polls status until done/failed. All Upload-Post HTTP lives in `src/lib/publish/uploadpost.ts`.

**Tech Stack:** Next.js 15 route handlers, Prisma (Postgres), pg-boss worker, vitest with real Postgres + s3rver, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-06-tu-dong-dang-kenh-design.md`

## Global Constraints

- Upload-Post base `https://api.upload-post.com`, header `Authorization: Apikey <key>`.
- Never call Upload-Post in tests: client takes `fetchImpl`; handler tests `vi.mock("@/lib/publish/uploadpost")`.
- Never put the raw Upload-Post response text or the key in an error, log or API response (use `redact()` from `src/lib/apikey.ts` for logs).
- All user-facing text Vietnamese, errors via `UserError` (`src/lib/google/errors.ts`).
- No automatic retry of a publish (duplicate post is worse than a missing one): `publish` never goes through `maybeRetry`.
- Exact user-facing messages (in `PUBLISH_MSG`, `src/lib/publish/uploadpost.ts`):
  - 401: `Khóa Upload-Post không đúng hoặc đã bị thu hồi.`
  - 403: `Gói Upload-Post hiện tại không cho đăng lên {Kênh}.`
  - 429: `Đã hết lượt đăng trong tháng của gói Upload-Post.`
  - not connected / reauth: `{Kênh} cần kết nối lại trên Upload-Post.`
  - other: `Đăng lên {Kênh} không thành công, vui lòng thử lại.`
  - no key: `Bạn chưa nhập khóa Upload-Post`
  - video gone: `Video đã hết hạn lưu trữ, hãy ghép lại.`
  - timeout: `Upload-Post chưa báo kết quả sau 20 phút, hãy kiểm tra trên kênh trước khi thử lại.`
- Platform labels: `tiktok` → `TikTok`, `facebook` → `Fanpage`, `youtube` → `YouTube`.
- Run tests in PowerShell (`npx vitest run <file>`), not Bash.

## Review Focus

1. **Render video already cleaned up** (`outputKey` null after 30 days) when approved or when the job runs → no post is created at approval; a running job fails with "Video đã hết hạn…" rather than crashing. Tests in Task 4 and Task 5.
2. **Worker restarts while a post is polling** → the post keeps its `requestId`, recovery re-queues it instead of failing it, the handler resumes polling and does not upload again. Tests in Task 5.
3. **Two approve clicks at once / approve → pending → approve** → still exactly one `Post` per platform (`createMany … skipDuplicates`). Test in Task 4.
4. **Caption empty or null, hashtags stored with or without `#`** → YouTube title falls back to project title, hashtag line always `#tag` once each. Tests in Task 2.
5. **Key deleted or profile not checked after approval** → job fails with `Bạn chưa nhập khóa Upload-Post`; approval with no checked platforms creates nothing. Tests in Task 4 and Task 5.

---

### Task 1: Schema — posts, publish settings, `publish` job type

**Files:**
- Modify: `prisma/schema.prisma` (enum `JobType`, model `Job`, model `Render`, model `User`; new `SocialPlatform`, `Post`, `PublishSettings`)
- Create: migration via `npx prisma migrate dev --name dang_kenh`
- Modify: `src/lib/jobs/queue.ts` (`JOB_TYPES`, `queueOptions`)
- Modify: `src/worker/index.ts` (concurrency for `publish` = 3)
- Test: `tests/db/schema.test.ts`, `tests/worker/queue.test.ts`

**Interfaces:**
- Produces:
  - `enum SocialPlatform { tiktok facebook youtube }`
  - `model Post { id, renderId → Render (Cascade), platform SocialPlatform, status StepStatus @default(queued), visibility String? /* "public" | "private" */, requestId String?, url String?, error String?, createdAt, postedAt DateTime?, jobs Job[]; @@unique([renderId, platform]) }`; `Render.posts Post[]`
  - `Job.postId String?` → `Post` (Cascade)
  - `model PublishSettings { userId String @id → User (Cascade), profile String, facebookPageId String?, platforms SocialPlatform[] /* connected at last check */, checkedAt DateTime? }`
  - `JobType` gains `publish`; `JOB_TYPES` includes it; `queueOptions("publish").expireInSeconds === 1800`.

- [ ] **Step 1: Write failing tests** — in `tests/db/schema.test.ts`: `it("allows one post per render and platform")` creating two `Post`s with same `(renderId, "tiktok")` rejects with Prisma `P2002`; a `facebook` one for the same render succeeds. In `tests/worker/queue.test.ts`: `expect(JOB_TYPES).toContain("publish")`, `expect(queueOptions("publish")).toEqual({ retryLimit: 0, expireInSeconds: 1800 })`.
- [ ] **Step 2: Run** `npx vitest run tests/db/schema.test.ts tests/worker/queue.test.ts` — expect FAIL (no `post` model / no `publish`).
- [ ] **Step 3: Edit schema, run migration, update `queue.ts` and worker concurrency.**
- [ ] **Step 4: Run the two test files** — expect PASS.
- [ ] **Step 5: Commit** `feat(publish): schema for posts and publish settings`.

### Task 2: Upload-Post client and post text

**Files:**
- Create: `src/lib/publish/uploadpost.ts`, `src/lib/publish/content.ts`
- Test: `tests/lib/uploadpost.test.ts`, `tests/lib/publish-content.test.ts`

**Interfaces:**
- Produces (`uploadpost.ts`):
  - `type Platform = "tiktok" | "facebook" | "youtube"`; `PLATFORM_LABEL: Record<Platform, string>`; `PUBLISH_MSG` (Global Constraints messages; parameterised ones as `(p: Platform) => string`).
  - `class UploadPostError extends UserError { code?: string }` — `code` carries Upload-Post's machine code (e.g. `tiktok_privacy_unavailable`) when present.
  - `getProfile(apiKey: string, username: string, fetchImpl?: typeof fetch): Promise<{ connected: Platform[]; reauth: Platform[] }>` — `GET /api/uploadposts/users/{username}`; a platform counts as connected if present in `social_accounts` and not `reauth_required`. 404 → `UserError("Không tìm thấy hồ sơ \"{username}\" trên Upload-Post")`.
  - `submitUpload(apiKey: string, input: { user: string; platform: Platform; video: Buffer; fileName: string; fields: Record<string, string>; idempotencyKey: string }, fetchImpl?): Promise<{ requestId: string }>` — multipart `POST /api/upload` with `user`, `platform[]`, `video` (Blob, `video/mp4`), `async_upload=true`, every entry of `fields`; header `Idempotency-Key`.
  - `getUploadStatus(apiKey: string, requestId: string, fetchImpl?): Promise<{ state: "pending" | "done" | "failed"; url?: string; code?: string; message?: string }>` — `GET /api/uploadposts/status?request_id=…`; `completed` + result `success` → done (url from `url ?? post_url`); `failed` or result `success:false` → failed; anything else pending.
  - Error mapping for non-2xx (submit/status/profile): 401, 403, 429, 404 as in Global Constraints; body `error_code`/`code` copied to `UploadPostError.code`; never the raw message.
- Produces (`content.ts`):
  - `hashtagLine(tags: string[]): string` — each tag trimmed, leading `#` stripped then re-added, empty dropped, duplicates removed, joined by space.
  - `postFields(platform: Platform, input: { caption: string | null; hashtags: string[]; projectTitle: string; facebookPageId?: string | null; tiktokPrivate?: boolean }): Record<string, string>`:
    - all: `description` = caption + `\n\n` + hashtag line (either part may be empty; trimmed).
    - youtube: `title` = first non-empty caption line with `#words` removed, cut to 100 chars, else `projectTitle` (cut to 100); `privacyStatus: "public"`.
    - tiktok: `title` = description cut to 2200 chars; `privacy_level` = `PUBLIC_TO_EVERYONE` (or `SELF_ONLY` when `tiktokPrivate`); `is_aigc: "true"`.
    - facebook: `title` = YouTube-style title; `facebook_media_type: "REELS"`; `facebook_page_id` only when given.

- [ ] **Step 1: Write failing tests** (fake `fetchImpl` returning `new Response(...)`):
  - `getProfile` → `{ connected: ["tiktok","youtube"], reauth: ["facebook"] }` from `social_accounts: { tiktok: {...}, youtube: {...}, facebook: { reauth_required: true } }`; sends `Authorization: Apikey k`.
  - `submitUpload` → request body is `FormData` with `platform[]` = `tiktok`, `async_upload` = `true`, `video` a Blob; `Idempotency-Key` header = given key; returns `{ requestId: "r1" }`.
  - status 401 → throws message `Khóa Upload-Post không đúng hoặc đã bị thu hồi.`; 403 for youtube → `Gói Upload-Post hiện tại không cho đăng lên YouTube.`; 400 with `{ error_code: "tiktok_privacy_unavailable", message: "secret k" }` → `.code === "tiktok_privacy_unavailable"` and `.message` does not contain `"secret"` (raw body text never leaks).
  - `getUploadStatus`: `{status:"completed", results:[{success:true, url:"https://t/1"}]}` → `{state:"done", url:"https://t/1"}`; `{status:"processing"}` → pending; `{status:"completed", results:[{success:false, message:"x", error_code:"tiktok_privacy_unavailable"}]}` → failed with that code.
  - `hashtagLine(["#a","b","a"," "])` → `"#a #b"`.
  - `postFields("youtube", { caption: "Dòng đầu #x\nDòng hai", hashtags: ["x"], projectTitle: "P" })` → `title: "Dòng đầu"`, `description: "Dòng đầu #x\nDòng hai\n\n#x"`, `privacyStatus: "public"`; caption `null` → `title: "P"`, `description: "#x"`; a 150-char first line → title length 100.
  - `postFields("tiktok", { …, tiktokPrivate: true })` → `privacy_level: "SELF_ONLY"`, `is_aigc: "true"`.
  - `postFields("facebook", { …, facebookPageId: null })` has no `facebook_page_id` key.
- [ ] **Step 2: Run** `npx vitest run tests/lib/uploadpost.test.ts tests/lib/publish-content.test.ts` — expect FAIL (modules missing).
- [ ] **Step 3: Implement both modules.**
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(publish): Upload-Post client and post text`.

### Task 3: Settings — key, profile, connection check

**Files:**
- Modify: `src/lib/apikey.ts` (`KeyProvider` adds `"uploadpost"`)
- Create: `src/app/api/publish/settings/route.ts` (GET, PUT), `src/app/api/publish/settings/check/route.ts` (POST)
- Create: `src/components/publish/PublishSettings.tsx`
- Modify: `src/app/cai-dat/page.tsx` (new section `id="dang-tu-dong"`, title `Đăng tự động`, after OpenRouter)
- Test: `tests/api/publish-settings.test.ts`

**Interfaces:**
- Consumes: `getProfile`, `Platform` (Task 2); `PublishSettings` model (Task 1).
- Produces:
  - `GET /api/publish/settings` → `{ last4: string | null, profile: string | null, facebookPageId: string | null, platforms: Platform[], reauth: Platform[], checkedAt: string | null }` (`reauth` only in the check response; GET returns `[]`).
  - `PUT /api/publish/settings` body `{ apiKey?: string (min 10), profile: string (1–64, /^[\w@-]+$/), facebookPageId?: string | null }` → runs the check (below) with the new or stored key; on success saves key (`saveUserKey(…, "uploadpost")`) and upserts `PublishSettings`; responds like GET plus `reauth`. Check failure → 400 with the `UserError` message, nothing saved.
  - `POST /api/publish/settings/check` → re-runs `getProfile` with stored key/profile, stores `platforms` + `checkedAt`, returns like PUT. No key → 400 `Bạn chưa nhập khóa Upload-Post`.
  - `getPublishTargets(userId: string): Promise<Platform[]>` in `src/lib/publish/settings.ts` — `[]` unless both a `uploadpost` key and settings exist; else stored `platforms`.
- UI copy: intro `Duyệt video xong, Muse tự đăng lên TikTok, Fanpage và YouTube qua Upload-Post. Tạo hồ sơ và nối ba kênh tại app.upload-post.com, rồi nhập khóa API và tên hồ sơ. TikTok cần gói trả phí.`; per platform row `Đã nối` / `Chưa nối` / `Cần kết nối lại`, plus link `https://app.upload-post.com/manage-users`; button `Kiểm tra kết nối`.

- [ ] **Step 1: Write failing tests** (`vi.mock("@/lib/publish/uploadpost", …)` keeping real `PLATFORM_LABEL`/`PUBLISH_MSG`, mocking `getProfile`):
  - PUT with key + profile, `getProfile` → `{connected:["tiktok","youtube"], reauth:["facebook"]}` → 200, body `platforms: ["tiktok","youtube"]`, `reauth: ["facebook"]`, `last4` = last 4 of key; `getUserKey(user.id, "uploadpost")` returns the key; `getPublishTargets` → `["tiktok","youtube"]`.
  - PUT when `getProfile` throws `UserError("Khóa Upload-Post không đúng hoặc đã bị thu hồi.")` → 400 with that error; no `ApiKey` row with provider `uploadpost`.
  - PUT with profile `"a b"` → 400.
  - POST check without key → 400 `Bạn chưa nhập khóa Upload-Post`.
  - GET response never contains the full key.
  - Unauthenticated → 401.
- [ ] **Step 2: Run** `npx vitest run tests/api/publish-settings.test.ts` — expect FAIL.
- [ ] **Step 3: Implement routes, `settings.ts`, component, page section.** Component follows `ApiKeyForm`'s pattern (`api`, `jsonInit` from existing helpers; key input blank = keep stored key).
- [ ] **Step 4: Run** — expect PASS. Also `npm run lint`.
- [ ] **Step 5: Commit** `feat(publish): Upload-Post settings and connection check`.

### Task 4: Approval starts posting; retry endpoint

**Files:**
- Create: `src/lib/publish/start.ts`
- Modify: `src/app/api/renders/[renderId]/review/route.ts`
- Create: `src/app/api/posts/[postId]/retry/route.ts`
- Modify: `src/lib/jobs/queue.ts` (`enqueue` input accepts `postId?: string`)
- Test: `tests/api/publish-start.test.ts`

**Interfaces:**
- Consumes: `getPublishTargets` (Task 3); `enqueue` (existing, extended).
- Produces:
  - `startPublishing(render: { id: string; projectId: string; outputKey: string | null }, userId: string): Promise<number>` — returns count of posts queued. `outputKey` null or no targets → 0. Otherwise `db.post.createMany({ data: targets.map(...), skipDuplicates: true })`, then for each post of this render with `status: "queued"` and no job yet (`jobs: { none: {} }`), `enqueue({ userId, projectId, type: "publish", postId })`.
  - Review route: after updating to `approved`, call `startPublishing`; response gains `posting: number`.
  - `POST /api/posts/[postId]/retry` — owner only (via `render.project.userId`), 404 otherwise; only when post `status === "failed"` (else 409 `Bài này không ở trạng thái lỗi`); resets `status: "queued", error: null, requestId: null, url: null, visibility: null`, enqueues a new `publish` job. Returns `{ ok: true }`.

- [ ] **Step 1: Write failing tests** (seed with `seedProject`; seed `ApiKey` uploadpost via `saveUserKey(user.id, "upk_test_key_123", "uploadpost")` and `PublishSettings { profile: "me", platforms: ["tiktok","facebook","youtube"] }`):
  - Approve a done render → `posting: 3`; three `Post` rows `queued`; three `Job` rows `type: "publish"` each with its `postId`.
  - Approve → pending → approve → still 3 posts, 3 jobs.
  - Two approvals in parallel (`Promise.all`) → 3 posts.
  - No uploadpost key → approve works, `posting: 0`, no posts.
  - `outputKey: null` → `posting: 0`.
  - `changes_requested` → no posts.
  - Retry a `failed` post → status `queued`, `requestId` null, a new job exists (2 jobs for that post); retry a `done` post → 409; another user's post → 404.
- [ ] **Step 2: Run** `npx vitest run tests/api/publish-start.test.ts tests/api/render-review.test.ts` — expect new file FAIL, old one PASS.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run both files** — expect PASS.
- [ ] **Step 5: Commit** `feat(publish): approving a render queues its posts`.

### Task 5: Worker `publish` handler, runner and recovery

**Files:**
- Create: `src/worker/handlers/publish.ts`
- Modify: `src/worker/registry.ts` (import it)
- Modify: `src/worker/runner.ts` (Google key not required for `publish`; `HandlerCtx` unchanged, `apiKey` `""` for publish)
- Modify: `src/worker/recovery.ts` (`failJobDomain` case `publish`; `recoverInterruptedJobs` resumes publish jobs whose post has a `requestId`)
- Test: `tests/worker/publish.test.ts`

**Interfaces:**
- Consumes: `submitUpload`, `getUploadStatus`, `UploadPostError`, `PUBLISH_MSG` (Task 2); `postFields` (Task 2); `getUserKey(userId, "uploadpost")`; `getObject` (`src/lib/storage.ts`); `Post`, `PublishSettings` (Task 1).
- Produces:
  - `handlePublish(job: Job, opts?: { pollMs?: number; timeoutMs?: number }): Promise<void>` — defaults `pollMs = 10_000`, `timeoutMs = 20 * 60_000`; registered with `registerHandler("publish", (job) => handlePublish(job))`.
  - Flow: load post + render + project title + settings; set post `running`. No uploadpost key or no settings → `UserError(PUBLISH_MSG.noKey)`. If `post.requestId` is null: `render.outputKey` null → `UserError(PUBLISH_MSG.videoGone)`; else `getObject`, `submitUpload` with `idempotencyKey = post.id`, `fileName = videoFileName(project.title)`, fields from `postFields`; save `requestId`. Poll `getUploadStatus` every `pollMs` until done/failed or `timeoutMs` → `UserError(PUBLISH_MSG.timeout)`.
  - TikTok privacy fallback: if submit throws, or status fails, with code `tiktok_privacy_unavailable` and this attempt was public → clear `requestId`, submit once more with `tiktokPrivate: true` and idempotency key `${post.id}:private`; on done set `visibility: "private"`. All other done → `visibility: "public"`.
  - Done → post `{ status: "done", url, visibility, postedAt: now, error: null }`.
  - `failJobDomain` for `publish`: `db.post.updateMany({ where: { id: job.postId, status: { in: ["queued","running"] } }, data: { status: "failed", error: message } })`.
  - Recovery: for a stale `publish` job whose post has `requestId`, mark the job failed (`INTERRUPTED`) but do **not** call `failJobDomain`; instead `enqueue` a new `publish` job for the same post (post stays `running`). Publish jobs without `requestId` fail as today.
  - `maybeRetry` already ignores non-scene jobs: confirm `publish` never auto-retries.

- [ ] **Step 1: Write failing tests** (`vi.mock("@/lib/publish/uploadpost", async (orig) => ({ ...(await orig<object>()), submitUpload, getUploadStatus }))`; `pollMs: 1`; seed render with a real MP4-ish buffer in fake S3 via `putObject`):
  - Happy path: submit called once with `idempotencyKey === post.id` and `platform === "tiktok"`, status pending then done → post `done`, `url` set, `visibility: "public"`, `requestId` saved.
  - Post already has `requestId` → `submitUpload` not called, polls and finishes.
  - Submit throws `UploadPostError` code `tiktok_privacy_unavailable` → second submit with `fields.privacy_level === "SELF_ONLY"` and key `${post.id}:private`; post `visibility: "private"`.
  - Status failed (other code) via `runJob` → job `failed`, post `failed` with the mapped message, no second submit, no new job.
  - `outputKey` null → post `failed`, error `Video đã hết hạn lưu trữ, hãy ghép lại.`
  - No uploadpost key → post `failed`, error `Bạn chưa nhập khóa Upload-Post`; user has no Google key and that is not the error (runner does not require Google for publish).
  - Timeout (`timeoutMs: 5`, status always pending) → error equals `PUBLISH_MSG.timeout`.
  - Recovery: a `running` publish job, post with `requestId: "r1"` → after `recoverInterruptedJobs({ runningOlderThanMs: 0 })` the post is still `running` and a new queued `publish` job exists for it; same without `requestId` → post `failed`.
- [ ] **Step 2: Run** `npx vitest run tests/worker/publish.test.ts` — expect FAIL.
- [ ] **Step 3: Implement handler, registry import, runner change, recovery changes.**
- [ ] **Step 4: Run** `npx vitest run tests/worker` — expect all PASS.
- [ ] **Step 5: Commit** `feat(publish): worker posts videos through Upload-Post`.

### Task 6: Studio shows posts; docs

**Files:**
- Modify: `src/lib/project/status.ts` (`RenderDTO.posts`, `ProjectStatusDTO.publishTargets`; include `posts` in the renders query)
- Modify: `src/components/studio/MergePanel.tsx` (`ReviewBox`)
- Create: `docs/publish.md`; Modify: `CLAUDE.md` (one paragraph under Architecture, linking `docs/publish.md`)
- Test: `tests/api/project-status.test.ts`

**Interfaces:**
- Consumes: `Post` (Task 1), `getPublishTargets` (Task 3), retry route (Task 4), `PLATFORM_LABEL` (Task 2).
- Produces:
  - `RenderDTO.posts: { id: string; platform: Platform; status: StepStatus; visibility: "public" | "private" | null; url: string | null; error: string | null }[]`, ordered tiktok, facebook, youtube.
  - `ProjectStatusDTO.publishTargets: Platform[]`.
- UI (in `ReviewBox`):
  - When `publishTargets.length` and status `pending`: approve button text `✓ Duyệt & đăng`, line under buttons `Sẽ đăng lên: TikTok, Fanpage, YouTube` (labels of targets). Otherwise unchanged `✓ Duyệt`.
  - When `posts.length`: one row per post — queued/running `Đang đăng…`; done `Đã đăng · Mở bài` (link `url`, new tab), done + private `Đã đăng (riêng tư) — vào kênh chuyển công khai · Mở bài`; failed `Lỗi: {error} · Thử lại` (POST retry then `refresh()`).
  - `REVIEW.approved.label` becomes `Đã duyệt`.
  - Studio's existing polling must keep polling while any post is queued/running (check how `Studio.tsx` decides to poll; add posts to that condition).
- `docs/publish.md`: Upload-Post sign-up (paid plan for TikTok), create profile + connect three channels at app.upload-post.com, enter key/profile in Cài đặt › Đăng tự động, what happens on approve, private TikTok fallback, retry, no deletion on un-approve.

- [ ] **Step 1: Write failing test** in `tests/api/project-status.test.ts`: render with posts `youtube done url`, `tiktok failed error "x"` → `renders[0].posts` ordered `[tiktok, youtube]` with those fields; `publishTargets` equals the seeded settings platforms; user without settings → `[]`.
- [ ] **Step 2: Run** `npx vitest run tests/api/project-status.test.ts` — expect FAIL.
- [ ] **Step 3: Implement DTO, `ReviewBox` UI, polling condition, docs.**
- [ ] **Step 4: Run** `npx vitest run tests/api/project-status.test.ts`, then `npm test` and `npm run lint` — expect PASS. Check `:3100` is not running before any `npm run build` (it clobbers the dev server's `.next`).
- [ ] **Step 5: Manual check** with dev server + worker: settings section renders; approving with no key behaves as before.
- [ ] **Step 6: Commit** `feat(publish): Studio shows per-channel posting status`.
