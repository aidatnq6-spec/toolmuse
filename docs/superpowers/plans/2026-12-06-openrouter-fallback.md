# OpenRouter fallback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When Google cannot make an image or scene video (quota, bad key, no credit, model unavailable), the worker makes it on the user's OpenRouter key instead and marks it "Tạo bằng OpenRouter".

**Architecture:** A new OpenRouter image client next to the existing OpenRouter video client; one helper `withOpenRouterFallback` that runs the Google call and, on an eligible error and a saved OpenRouter key, runs the OpenRouter call. The three handlers (`image_gen`, `scene_image`, `scene_video`) wrap their Google branch with it and store which provider made the result in new nullable `via` columns, shown in the UI.

**Tech Stack:** Next.js 15, Prisma 7, vitest with real Postgres, OpenRouter HTTP API (fetch).

**Spec:** docs/superpowers/specs/2026-12-06-openrouter-fallback-design.md

## Global Constraints

- Fallback only on: `KeyError` with reason `"invalid"` or `"quota"`, or a `UserError` whose `userMessage` is `MSG.noCredit` or `MSG.noModel`. Never on blocked content, `MSG.busy`, network errors.
- No OpenRouter key saved → the original Google error is thrown unchanged.
- OpenRouter fails → its own mapped error is thrown (never raw provider text, never the key).
- Only the `MEDIA_MODE === "google"` branch falls back; mock/offline unchanged. Projects with `videoProvider: "openrouter"` unchanged.
- Marker value is the string `"openrouter"`; `null` means Google/mock. Every new result rewrites it.
- UI copy exactly: `Tạo bằng OpenRouter`.
- Vitest from PowerShell. CRLF files (MergePanel.tsx, AppShell.tsx) edited only with the Edit tool.

## Review Focus

- Google 429 on scene image with OpenRouter key → scene done, `imageVia: "openrouter"` (Task 3 test).
- Google 429 without OpenRouter key → scene failed with "Hết hạn mức Google…" exactly as today (Task 2 test).
- Blocked content from Google → no OpenRouter call (Task 2 test).
- OpenRouter answer with no image (content filter) → `MSG.blockedScene`, other → `NO_IMAGE` (Task 1 tests).
- Re-generating with Google after an OpenRouter result clears the marker (Task 3 test on image_gen).

---

### Task 1: OpenRouter image client

**Files:**
- Create: `src/lib/openrouter/image.ts`
- Modify: `src/lib/openrouter/video.ts` (export `mapError` as `mapOpenRouterError`), `src/lib/env.ts` (add `OPENROUTER_IMAGE_MODEL: z.string().min(1).default("google/gemini-2.5-flash-image")`), `.env.example` if present
- Test: `tests/lib/openrouter-image.test.ts`

**Interfaces:**
- Produces: `generateImageOpenRouter(apiKey: string, refs: Buffer[], prompt: string, aspect: string, opts?: { model?: string; fetchImpl?: typeof fetch }): Promise<Buffer>`; `mapOpenRouterError(status: number, message: string): UserError`.

Request: `POST https://openrouter.ai/api/v1/chat/completions`, `Authorization: Bearer <key>`, body `{ model, modalities: ["image","text"], image_config: { aspect_ratio: aspect }, messages: [{ role: "user", content: [...refs as {type:"image_url", image_url:{url:"data:image/jpeg;base64,…"}}, {type:"text", text: prompt}] }] }`. Answer image: `choices[0].message.images[0].image_url.url` — a `data:` URL (decode base64) or an http URL (fetch it). No image: `finish_reason`/`native_finish_reason` matching /content_filter|safety|prohibit/i → `UserError(MSG.blockedScene)`, else `UserError(NO_IMAGE)`. fetch throwing → `UserError(MSG.network)`.

- [ ] **Step 1: Write failing tests** in `tests/lib/openrouter-image.test.ts` with a fake `fetchImpl`:
  - `sends refs, prompt and aspect, returns the decoded image`: asserts URL ends `/api/v1/chat/completions`, header `Authorization: Bearer sk-or-x`, body `model === "google/gemini-2.5-flash-image"`, `image_config.aspect_ratio === "4:5"`, two `image_url` parts then one text part; result equals the bytes put in the data URL.
  - `maps 402 to the OpenRouter no-credit message`: `rejects.toMatchObject({ userMessage: OR_MSG.noCredit })`; and 401 → `OR_MSG.invalidKey`.
  - `content filter without image → MSG.blockedScene; empty answer → NO_IMAGE`.
- [ ] **Step 2:** `npx vitest run tests/lib/openrouter-image.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement as above.
- [ ] **Step 4:** Same command → PASS; `npx vitest run tests/lib/openrouter-video.test.ts` still PASS.
- [ ] **Step 5:** Commit `feat(openrouter): image generation client`.

### Task 2: Fallback helper

**Files:**
- Create: `src/lib/openrouter/fallback.ts`
- Test: `tests/lib/openrouter-fallback.test.ts` (uses DB: `resetDb`, `authedUser`, `saveUserKey`)

**Interfaces:**
- Produces: `type Via = "google" | "openrouter"`; `canFallBack(err: unknown): boolean`; `withOpenRouterFallback<T>(userId: string, google: () => Promise<T>, openrouter: (orKey: string) => Promise<T>): Promise<{ value: T; via: Via }>`.

- [ ] **Step 1: Write failing tests:**
  - `canFallBack`: true for `new KeyError("quota")`, `new KeyError("invalid")`, `new UserError(MSG.noCredit)`, `new UserError(MSG.noModel)`; false for `new KeyError("network")`, `new UserError(MSG.blockedScene)`, `new UserError(MSG.busy)`, `new Error("x")`.
  - `returns Google's result with via "google"` (openrouter fn not called).
  - `on quota with an OpenRouter key, calls OpenRouter with that key`: `{ value: "or", via: "openrouter" }`, fn received `"sk-or-v1-abcdefghijklmnopqrstuvwxyz0001"`.
  - `without an OpenRouter key, rethrows the Google error`: `rejects.toBe(theKeyError)`.
  - `blocked content is not retried on OpenRouter`.
  - `OpenRouter's own error is what the user sees`: OR fn throws `UserError(OR_MSG.noCredit)` → rejects with that.
- [ ] **Step 2:** `npx vitest run tests/lib/openrouter-fallback.test.ts` → FAIL.
- [ ] **Step 3:** Implement (key via `getUserKey(userId, "openrouter")`, looked up only after an eligible failure).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(openrouter): fall back from Google on quota/key/credit errors`.

### Task 3: Handlers use the fallback and record `via`

**Files:**
- Modify: `prisma/schema.prisma` (`Scene.imageVia String?`, `Scene.videoVia String?`, `GeneratedImage.via String?`) + migration `npx prisma migrate dev --name provider_via`
- Modify: `src/lib/google/image.ts` — extract `sceneImageInput(refs, scene, config, globalStyle?, product?): { photos: Buffer[]; prompt: string }` and use it inside `generateSceneImage`
- Modify: `src/worker/handlers/images.ts` (`handleImageGen`), `src/worker/handlers/scene-image.ts`, `src/worker/handlers/scene-video.ts`
- Test: `tests/worker/images.test.ts`, `tests/worker/scene-image.test.ts`, `tests/worker/video-provider.test.ts`

**Interfaces:**
- Consumes: `withOpenRouterFallback`, `generateImageOpenRouter`, existing `generateSceneVideoOpenRouter(orKey, image, scene, config, { globalStyle, product })`.
- Produces: DB columns `Scene.imageVia`, `Scene.videoVia`, `GeneratedImage.via` = `"openrouter"` | `null`.

Handlers: in the Google branch only, `const { value, via } = await withOpenRouterFallback(job.userId, () => googleCall, (k) => orCall(k))`; save `via === "openrouter" ? "openrouter" : null` with the result (mock branch saves `null`). image_gen sends `refs` (logo excluded, as today) and the same `prompt` and `aspect`. scene_image sends `sceneImageInput(...)`'s photos and prompt with `config.aspectRatio`. Tests mock `@/lib/openrouter/image` / `generateSceneVideoOpenRouter` like `video-provider.test.ts` does; Google 429 via `generateContent.mockRejectedValue(Object.assign(new Error("quota"), { status: 429 }))`; Google video via `vi.mock("@/lib/google/video", …)` in a MEDIA_MODE=google test file section (video-provider.test.ts is offline — add a new file `tests/worker/video-fallback.test.ts` instead).

- [ ] **Step 1: Write failing tests:**
  - images.test.ts `falls back to OpenRouter on Google quota and marks the image`: user has OR key; Google rejects 429; OR mock returns a png; job `done`; image `{ status: "done", via: "openrouter" }`; OR mock called with `(orKey, refs(2), prompt, "16:9")`.
  - images.test.ts `a Google redraw clears the OpenRouter mark`: seed image with `via: "openrouter"`, Google succeeds → `via` null.
  - scene-image.test.ts `falls back on quota → imageStatus done, imageVia "openrouter"`; and `without an OpenRouter key keeps the quota error` → scene `error === "Hết hạn mức Google, thử lại sau ít phút"`.
  - video-fallback.test.ts `Google video quota → OpenRouter video, videoVia "openrouter"`.
- [ ] **Step 2:** run those files → FAIL.
- [ ] **Step 3:** Schema + migration, `sceneImageInput`, handler changes.
- [ ] **Step 4:** run those files → PASS; `npm test` green.
- [ ] **Step 5:** Commit `feat(worker): make images and videos on OpenRouter when Google refuses`.

### Task 4: Show "Tạo bằng OpenRouter"

**Files:**
- Modify: `src/lib/project/status.ts` (scene DTO `imageVia?: "openrouter"`, `videoVia?: "openrouter"`, only when set and the step is done), `src/lib/images/status.ts` (`ImageDTO.via?: "openrouter"`, only when done)
- Modify: `src/components/studio/SceneColumns.tsx` (small muted line `Tạo bằng OpenRouter` under the image / video when set), `src/components/images/ImageSetView.tsx` (same line on the image card)
- Modify: `CLAUDE.md` (one sentence under Media modes and providers)
- Test: `tests/api/image-sets.test.ts` (detail DTO has `via: "openrouter"`), a project status test (existing file that covers `getProjectState`/scene DTO — find with `rg "imageUrl" tests`)

- [ ] **Step 1:** Failing DTO tests.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** DTO + UI + CLAUDE.md.
- [ ] **Step 4:** Run → PASS; `npm test`, `npm run lint`, `npx tsc --noEmit` clean.
- [ ] **Step 5:** Commit `feat(ui): mark images and videos made on OpenRouter`.
