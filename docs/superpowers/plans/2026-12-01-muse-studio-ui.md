# Muse Studio UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 5-step wizard with a single dark "Studio" screen whose layout, options and flow follow the reference tool, plus the new script/scene/merge options the spec lists.

**Architecture:** Backend stays (Next.js routes, pg-boss worker, Gemini/Omni, mock media). We extend the project config (v2, backward compatible), add scene/project/render fields and a `UserPreset` table, extend FFmpeg merge (silence trim, subtitle styles, CTA end card, logo, 16:9, progress), add auto-retry in the runner, then build `src/components/studio/*` and delete `src/components/wizard/*`.

**Tech Stack:** unchanged (Next.js 15, TypeScript, Tailwind 4, Prisma 7, pg-boss 12, @google/genai, FFmpeg, Vitest, puppeteer-core in scratchpad for screenshots).

**Spec:** `docs/superpowers/specs/2026-12-01-muse-studio-ui-design.md` (parent: `docs/superpowers/specs/2026-12-01-muse-design.md`)

## Global Constraints
- Look: dark background + yellow accent (owner's choice A). Muse's own name/logo only — never VANZO name, logo, watermark, phone, or their graphics.
- No "Tài khoản Muse / Đã kết nối / Xem Muse đang làm gì"; "Mở thư mục" → **Tải video**.
- All UI copy Vietnamese; section/button names as in spec §3 (e.g. "KIỂU VIDEO", "Ý TƯỞNG VIDEO", "LỜI THOẠI", "KỸ THUẬT", "① Lập kịch bản", "② Tạo ảnh tất cả cảnh", "③ Tạo video tất cả cảnh", "④ Ghép phim", "GHÉP THÀNH VIDEO HOÀN CHỈNH", "Viết caption + hashtag", "TIẾP THEO").
- Option lists exactly as spec §4 and §5 tables.
- Everything verifiable with `MEDIA_MODE=mock` (no Google spend).
- Existing projects (config v1) must keep working.

## Review Focus
1. **Old projects** (config with `voice:"nu"`, `visualStyle:"Studio"`, no `voicePreset`) open in Studio and can re-script → defaults mapped. *(Task 1 step 1)*
2. **Mock/silent clips with "Tự cắt khoảng lặng" on** → clip is kept whole, never trimmed to 0 s. *(Task 4 step 1)*
3. **16:9 project** → images/videos requested 16:9 and merge outputs 1920×1080 with subtitles placed for landscape. *(Task 2, Task 4)*
4. **Auto-retry** never retries content refusal, missing key or empty prepaid credit; stops after N. *(Task 3 step 1)*
5. **Huge logo PNG** → scaled to ≤ 18% of video width, top-right, never covers the frame. *(Task 4 step 1)*

---

### Task 1: Config v2 (options, voices, hooks, speech modes, aspect, auto-retry) + prompts

**Files:** Modify `src/lib/project/options.ts`, `src/lib/project/prompts.ts`, `src/app/api/projects/[id]/config/route.ts` · Test `tests/lib/options.test.ts`, `tests/lib/prompts.test.ts`, `tests/api/projects.test.ts`

**Interfaces — Produces:**
- `VISUAL_STYLES = ["Vlog thực tế","Điện ảnh","Studio sản phẩm","Livestream bán hàng","Hoài cổ 90s"]`; `MOODS = ["Tự nhiên, điềm đạm","Vui tươi, năng lượng","Sang trọng","Hài hước"]`.
- `VOICE_PRESETS: { id: string; region: "bac"|"nam"|"tay"; gender: "nu"|"nam"; label: string; style: string }[]` — ids/labels: `bac-nu-chuan` Nữ Hà Nội (Chuẩn), `bac-nu-ngot` Nữ Hà Nội (Ngọt ngào), `bac-nam-chuan` Nam Hà Nội (Chuẩn), `nam-nu-chuan` Nữ Sài Gòn (Chuẩn), `nam-nu-tre` Nữ Sài Gòn (Trẻ trung), `nam-nam-chuan` Nam Sài Gòn (Chuẩn), `nam-nam-nangdong` Nam Sài Gòn (Năng động), `tay-nu-mocmac` Nữ miền Tây (Mộc mạc), `tay-nam-chanchat` Nam miền Tây (Chân chất). `style` = short Vietnamese delivery hint used in prompts.
- `HOOKS = { auto: "Tự chọn (AI quyết định)", cau_hoi: "Câu hỏi gây tò mò", bat_ngo: "Phản ứng bất ngờ", van_de: "Nêu vấn đề", gia_soc: "Giá sốc/ưu đãi" }`.
- `ProjectConfigSchema` adds: `voicePreset: string` (must exist and match `region`), `hook: keyof HOOKS` (default `"auto"`), `speechMode: "tu_nhien"|"long_tieng"|"nguyen_van"`, `aspectRatio: "9:16"|"16:9"` (default `"9:16"`), `autoRetry: 0|1|2` (default 0). `voice` kept, derived from preset. A `z.preprocess` upgrades v1 configs: missing `voicePreset` → `${region}-${voice}-chuan` (tay → `tay-nu-mocmac`/`tay-nam-chanchat`); unknown `visualStyle`/`mood` → first list item.
- `ProjectConfigDraftSchema` = same fields all optional (for autosave). `PUT /api/projects/[id]/config` accepts `?draft=1` → validates with draft schema and stores merged config; without `draft` behaves as today.
- `voiceLabel(c)` → preset label + style; `buildScriptPrompt` adds hook line (`"Cảnh 1 mở đầu kiểu: <hook>"`, omitted for auto) and for `long_tieng`: `"Lời thoại là giọng đọc lồng tiếng ngoài khung hình, nhân vật không nói trực tiếp"`; asks for `globalStyle` + per-scene `title`. `buildVideoPrompt` for `long_tieng`: no lip-sync line, "nhân vật không nói". Aspect ratio text from config.

- [ ] **Step 1: Failing tests:** v1 config `{…voice:"nu", region:"nam", visualStyle:"Studio", mood:"Nhẹ nhàng"}` parses to `voicePreset:"nam-nu-chuan"`, `visualStyle:"Vlog thực tế"`, `hook:"auto"`, `aspectRatio:"9:16"`, `autoRetry:0` **(Review Focus 1)**; `voicePreset:"bac-nu-chuan"` with `region:"nam"` rejected; `buildScriptPrompt` with `hook:"cau_hoi"` contains "Câu hỏi gây tò mò"; `long_tieng` prompt contains the lồng tiếng sentence; voice label for `nam-nam-nangdong` contains "Nam Sài Gòn (Năng động)"; draft PUT with `{productName:"A"}` returns 200 and stores it, non-draft PUT with same body returns 400.
- [ ] **Step 2:** `npx vitest run tests/lib/options.test.ts tests/lib/prompts.test.ts tests/api/projects.test.ts` → FAIL.
- [ ] **Step 3:** Implement. **Step 4:** Run → PASS; full suite green.
- [ ] **Step 5:** Commit `feat: project config v2 (voices, hooks, lồng tiếng, aspect, auto-retry)`.

---

### Task 2: Schema + script/scene/style data (global style, titles, Có sản phẩm, Tắt tiếng, aspect ratio, presets, uploads)

**Files:** Modify `prisma/schema.prisma` (+ migration `studio`), `src/lib/google/script.ts`, `src/worker/handlers/script.ts`, `src/lib/google/image.ts`, `src/worker/handlers/scene-image.ts`, `src/lib/google/video.ts`, `src/lib/media/mock.ts`, `src/lib/project/status.ts`, `src/app/api/projects/[id]/script/route.ts`, `src/app/api/projects/[id]/assets/route.ts`, `src/lib/project/upload.ts` · Create `src/app/api/projects/[id]/style/route.ts`, `src/app/api/scenes/[sceneId]/route.ts` (PATCH), `src/app/api/scenes/[sceneId]/upload/route.ts`, `src/app/api/presets/route.ts`, `src/app/api/presets/[id]/route.ts` · Test `tests/lib/script.test.ts`, `tests/lib/image.test.ts`, `tests/lib/video.test.ts`, `tests/lib/mock-media.test.ts`, `tests/api/scenes-extra.test.ts`, `tests/api/presets.test.ts`

**Interfaces — Produces:**
- Prisma: `Project.globalStyle String @default("")`; `Scene.title String @default("")`, `Scene.hasProduct Boolean @default(true)`, `Scene.muteOnMerge Boolean @default(false)`; `AssetKind += logo`; `Render.progress Int @default(0)`, `Render.progressText String?`; `Job.attempt Int @default(0)`; `model UserPreset { id, userId, name, config Json, createdAt; @@unique([userId, name]) }`.
- `generateScript` returns `{ globalStyle: string; scenes: (ScriptScene & { title: string })[] }`; handler stores `Project.globalStyle` + scene titles.
- `buildImagePrompt/buildVideoPrompt(s, c, …, globalStyle?: string)` include `"Phong cách chung: …"` when non-empty and the config aspect ratio; `generateSceneImage` gets `imageConfig.aspectRatio = config.aspectRatio` and **omits product refs when `scene.hasProduct === false`**; Omni `aspect_ratio = config.aspectRatio`; `mockSceneImage(refs, index, aspect)` outputs 1080×1920 or 1920×1080; `mockSceneVideo(img, seconds, aspect)`.
- `PUT /api/projects/[id]/style {globalStyle}` (≤ 2000 chars) → resets nothing. `PATCH /api/scenes/[id] {title?, hasProduct?, muteOnMerge?}`; changing `hasProduct` resets `imageStatus`/`videoStatus` to `idle`. `PUT /script` scenes accept `title`.
- `POST /api/scenes/[id]/upload` multipart `kind=image|video`: image → validateUpload + normalize to PNG in scene aspect, sets `imageStatus:done`, resets video; video → MP4/MOV ≤ 100 MB sniffed (`ftyp`), sets `videoStatus:done`.
- Assets route accepts `kind=logo` (PNG only, ≤ 5 MB, one per project, replaces).
- Presets: `GET /api/presets` → `{presets:{id,name,config}[]}`; `POST {name, config}` saves config **without `idea` and `productName`** (and `verbatimScript`), upserts by name; `DELETE /api/presets/[id]` (own only).
- `ProjectStatusDTO` adds `project.globalStyle`, `scenes[].title/hasProduct/muteOnMerge`, `assets` includes logo, `renders[].progress/progressText`.

- [ ] **Step 1: Failing tests:** script JSON with `globalStyle` + titles stored; `hasProduct:false` image request carries only character refs; 16:9 config → image `aspectRatio:"16:9"`, Omni `aspect_ratio:"16:9"`, mock image 1920×1080 **(Review Focus 3)**; PATCH `hasProduct` resets statuses; scene upload of a JPEG sets `imageStatus:done` and stores PNG; preset POST drops `idea`/`productName`; other user's preset DELETE → 404; logo upload rejects JPEG.
- [ ] **Step 2:** FAIL. **Step 3:** `npx prisma migrate dev --name studio`; implement. **Step 4:** PASS + full suite. **Step 5:** Commit `feat: studio data — global style, scene titles/flags, uploads, presets, aspect ratio`.

---

### Task 3: Auto-retry in the runner

**Files:** Modify `src/worker/runner.ts`, `src/lib/jobs/queue.ts` · Test `tests/worker/auto-retry.test.ts`

**Interfaces — Produces:** `isRetryable(err): boolean` — false for `MSG.blockedScene`, `MSG.blockedPrompt`, `MSG.noCredit`, `KeyError`, "Bạn chưa nhập API key", "Cần tạo ảnh cảnh này trước"; true otherwise. On failure of a `scene_image`/`scene_video` job whose project `config.autoRetry > job.attempt` and `isRetryable`, the runner marks the job failed, sets the scene status back to `queued` and enqueues a new job with `attempt + 1` (via `enqueue({..., attempt})`), instead of failing the scene.

- [ ] **Step 1: Failing tests:** autoRetry 1 + handler throws busy → second job created with `attempt:1`, scene `queued`; second failure → scene `failed`; autoRetry 2 + `blockedScene` → no retry **(Review Focus 4)**; 402 noCredit → no retry.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: auto-retry scene jobs on transient errors`.

---

### Task 4: Merge v2 — silence trim, subtitle styles, top position, CTA end card, logo, 1.15x, 16:9, progress

**Files:** Modify `src/lib/media/subtitles.ts`, `src/lib/media/ffmpeg.ts`, `src/worker/handlers/render.ts`, `src/app/api/projects/[id]/render/route.ts` · Test `tests/lib/subtitles.test.ts`, `tests/lib/ffmpeg.test.ts`, `tests/worker/render.test.ts`

**Interfaces — Produces:**
- `RenderSettingsSchema` adds `trimSilence: boolean` (default false), `subtitleStyle: "tiktok"|"co_dien"|"nen_den"` (default "tiktok"), `position: "tren"|"giua"|"duoi"`, `ctaEnd: boolean` (default false), `ctaText: string` (default "Bấm giỏ hàng mua ngay", ≤ 60), `logoAssetId?: string`, `speed: 1|1.15|1.25`.
- `buildAss(scenes, settings, aspect: "9:16"|"16:9")`: PlayRes 1080×1920 or 1920×1080; styles — tiktok: Bold, UPPERCASE text, primary `&H00FFFFFF`, outline 6 black, every 2nd line yellow `&H0000D7FF`; co_dien: regular weight, outline 3; nen_den: BorderStyle 3 with back colour `&H80000000`; alignment tren=8, giua=5, duoi=2.
- `detectSpeechBounds(clip: string): Promise<{start:number; end:number}>` via `silencedetect=noise=-35dB:d=0.3`; returns `{0, duration}` when the clip is all silence or has no audio.
- `mergeScenes` input adds `trim?: ({start,end}|null)[]`, `mute?: boolean[]`, `logoPath?`, `ctaImage?` + `ctaText?`, `aspect`, `onProgress?(pct:number)`; CTA = 2.5 s card from product image (cover, darkened 40%) with ctaText in Be Vietnam Pro Bold centered, appended after scenes (music continues, silence for voice); logo scaled to width ≤ 18% of video width, 40 px margin top-right; output 1080×1920 or 1920×1080; progress parsed from `-progress pipe:1` `out_time_ms` / expected total.
- Render handler updates `Render.progress`/`progressText` ("Phân tích cảnh 2/4…", "Ghép video… 57%", "Viết caption…") throttled to 1 write/s.

- [ ] **Step 1: Failing tests:** `detectSpeechBounds` on all-silent lavfi clip → `{start:0,end:≈2}` **(Review Focus 2)**; on clip with 0.8 s silence + tone + 0.6 s silence → start≈0.8 (±0.15), end≈ duration-0.6; tiktok ASS line upper-cased and contains `\\b1`-style bold via style; nen_den style BorderStyle 3; `position:"tren"` → alignment 8; 16:9 merge → 1920×1080 **(Review Focus 3)**; CTA adds 2.5 s (±0.15); 1000×1000 logo → overlay width ≤ 194 px on 1080 output (check via filter graph builder `logoFilter(width)`), **(Review Focus 5)**; `onProgress` called with increasing values ending ≥ 95; speed 1.15 accepted.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: merge v2 — trim silence, subtitle styles, CTA card, logo, 16:9, progress`.

---

### Task 5: Studio UI (dark theme, sidebar, step buttons, scene columns, lightbox, merge + caption panels, project tabs)

**Files:** Modify `src/app/globals.css`, `src/app/du-an/[id]/page.tsx`, `src/components/AppShell.tsx`, `src/components/ui.tsx` · Create `src/components/studio/Studio.tsx`, `Sidebar.tsx`, `ImageSlots.tsx`, `StepButtons.tsx`, `SceneColumns.tsx`, `SceneCard.tsx`, `Lightbox.tsx`, `MergePanel.tsx`, `CaptionPanel.tsx`, `ProjectTabs.tsx`, `useStudioState.ts` · Delete `src/components/wizard/*` · Test `tests/lib/studio-state.test.ts`

**Interfaces — Consumes:** all routes above. **Produces:** `stepState(d: ProjectStatusDTO): { step: 1|2|3|4; done: [boolean,boolean,boolean,boolean]; counts: {images:[number,number]; videos:[number,number]}; next: 1|2|3|4 }` (pure, in `useStudioState.ts`), `recentProjects` localStorage key `muse.recentProjects` (max 8).
- Theme: `--background #0b0f1a`, `--card #131a2b`, `--border #23304a`, `--foreground #e7ecf5`, `--muted #8a96ad`, `--accent #facc15`, `--accent-fg #111827`, `--ok #16a34a` (video buttons). Applies app-wide (login/settings too).
- Sidebar autosaves config with `PUT …/config?draft=1` 600 ms after last change; step ① validates full config first and scrolls to + outlines the first invalid field.
- Layout ≥ 1024 px: sidebar 340 px left (scroll) with step buttons sticky bottom; main area scrolls; scenes in a horizontal scroller of 260 px columns. < 1024 px: stacked, step buttons fixed bottom.
- Empty state text exactly: "THÊM ẢNH, NHẬP Ý TƯỞNG RỒI BẤM “1. LẬP KỊCH BẢN”" + "Quy trình: 1. Lập kịch bản → 2. Tạo ảnh từng cảnh (khuyên nhân vật, sản phẩm) → 3. Tạo video từ ảnh → 4. Ghép phim".
- Lightbox: click image/video → modal with title "Cảnh N: <title>", Esc/× closes.

- [ ] **Step 1: Failing tests (`stepState`):** no scenes → next 1; scenes all idle → next 2, counts images [0,4]; 4/4 images, 0/4 videos → next 3; all videos → next 4; render done → done all true.
- [ ] **Step 2:** FAIL. **Step 3:** Implement components; remove wizard. **Step 4:** PASS; `npx tsc --noEmit`, `npx eslint src`.
- [ ] **Step 5 (visual):** restart dev server **after** any `next build` (never run both on `.next`); screenshot with scratchpad puppeteer at 1440×900 and 390×844: empty project, scripted project (4 columns), merge panel; check against spec §3 sketch; no "VANZO" text anywhere (`grep -ri vanzo src` empty).
- [ ] **Step 6:** Commit `feat: Muse Studio single-screen UI`.

---

### Task 6: End-to-end in mock mode + docs

**Files:** Modify `spike/e2e.ts`, `docs/deploy.md` (nothing env-related changes beyond notes) · Test: e2e run

- [ ] **Step 1:** Update `spike/e2e.ts` to the new APIs (draft config, style, scene flags, merge v2 with tiktok subtitles + CTA + logo + trimSilence) and run it against `MEDIA_MODE=mock`; expected: finished MP4 1080×1920, duration ≈ scenes×8 + 2.5 s, caption present.
- [ ] **Step 2:** Extract 3 frames (scene subtitle, CTA card, logo corner) and view them.
- [ ] **Step 3:** Commit `test: studio end-to-end in mock mode`.

## Not in this plan
TTS voice-over (old Task 11), real-Google voice test (waiting for owner's credits), credit/license/admin phase.
