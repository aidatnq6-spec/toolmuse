# Dự án từ ý tưởng Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user start a Muse project from one sentence (no photos), with the product optional everywhere, scene images made in Google Flow, and the rest of the pipeline unchanged.

**Architecture:** A pure product context (`ProductCtx`) decides one of three prompt modes: `sales` (has product + sales template, exact old text), `soft` (template `y_tuong` + product) and `none` (no product). Every prompt builder takes an optional `ProductCtx` whose default reproduces today's text, so existing callers stay byte-identical until they pass the real context. A new `POST /api/projects/from-idea` creates a project with idea defaults and enqueues the script job; the Studio gets Flow image prompts, copy-all and bulk image upload.

**Tech Stack:** Next.js 15 app routes, Prisma 7 / Postgres, zod, Gemini (`@google/genai`, mocked in tests), sharp, vitest (run from PowerShell).

**Spec:** `docs/superpowers/specs/2026-12-04-du-an-tu-y-tuong-design.md`

## Global Constraints

- All user-facing text is Vietnamese.
- Projects that have a product and use a sales template keep byte-identical prompt and caption text (script, image, video, Flow, caption, shorten-lines).
- "Có sản phẩm" = `productName.trim()` non-empty OR at least one `product` asset. One function decides it everywhere.
- Sales templates (`review`, `dap_hop`, `truoc_sau`, `ke_chuyen`, `pov_dung_thu`) need a product; with no product only `y_tuong` is allowed. Never switch template silently.
- No-product prompts never contain "Sản phẩm" / "sản phẩm"; `FIXED_CONSTRAINT_NO_PRODUCT = "Giữ nguyên nhân vật, bối cảnh. Không tự ý thay đổi. Không làm biến dạng."`
- Muse never drives Google Flow. Tests never call Google.
- Run tests from PowerShell (`npx vitest run …`); Git Bash breaks the runner.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A project with product photos but an empty `productName` on a sales template: prompts must say "sản phẩm trong ảnh tham chiếu", never "Sản phẩm: ." (Task 2 test).
2. A user who deletes every product from a sales-template project and re-scripts: 400 with the Vietnamese hint to pick "Ý tưởng tự do", template unchanged (Task 1 test).
3. Bulk image upload with more files than scenes: extra files skipped and reported, earlier scenes still updated (Task 7 test on the pure helper).
4. Idea text that is one very long line with no spaces: title still ≤ 60 chars + "…" (Task 5 test).
5. Offline/mock image step on a project with zero assets: plain frame of the right size, no throw (Task 4 test).

---

### Task 1: Product context, optional product name, input check, idea template

**Files:**
- Create: `src/lib/project/product.ts`
- Modify: `src/lib/project/options.ts` (`productName` field), `src/lib/project/upload.ts` (`checkInputs`), `src/app/api/projects/[id]/script/route.ts`, `config/templates.json`
- Test: `tests/lib/product.test.ts`, `tests/lib/options.test.ts`, `tests/api/script-route.test.ts`

**Interfaces:**
- Produces (in `product.ts`):
  - `type ProductCtx = { name: string; productPhotos: boolean; characterPhotos: boolean }`
  - `productCtx(config: Pick<ProjectConfig, "productName">, assets: { kind: string }[]): ProductCtx`
  - `legacyCtx(config: Pick<ProjectConfig, "productName">): ProductCtx` → `{ name: config.productName, productPhotos: true, characterPhotos: true }` (the default every builder uses, reproducing today's text)
  - `hasProduct(p: ProductCtx): boolean`
  - `productLabel(p: ProductCtx): string` → trimmed name, else `"sản phẩm trong ảnh tham chiếu"`
  - `IDEA_TEMPLATE_ID = "y_tuong"`
  - `type PromptMode = "sales" | "soft" | "none"`; `promptMode(templateId: string, p: ProductCtx): PromptMode` (`none` if no product; `soft` if template is `y_tuong`; else `sales`)
- Produces (in `upload.ts`): `checkInputs(config: Pick<ProjectConfig, "productName" | "idea" | "templateId">, assets: { kind: string }[]): string | null`

- [ ] **Step 1: Write failing tests**
  - `product.test.ts`: `hasProduct` for name only → true, product photo only → true, neither → false, whitespace name → false. `productLabel` returns the name, or "sản phẩm trong ảnh tham chiếu" when it is empty. `promptMode`: ("review", product) → "sales"; ("y_tuong", product) → "soft"; (any template, no product) → "none".
  - `options.test.ts`: a config with `productName: ""` parses; the existing `validConfig` still parses unchanged.
  - `script-route.test.ts`:
    - idea-only project (no assets, `idea: "cô gái dắt mèo"`, `templateId: "y_tuong"`, `productName: ""`) → 200 and a script job.
    - No idea, no product → 400 `"Nhập ý tưởng hoặc tải ít nhất 1 ảnh sản phẩm"`.
    - Idea, no product, `templateId: "review"` → 400 `"Mẫu kịch bản này cần tên hoặc ảnh sản phẩm — hãy chọn “Ý tưởng tự do”"`, and the stored template is still "review".
    - The existing "refuses to start without a product image" test now uses a config with no product name and no idea.
- [ ] **Step 2: Run** `npx vitest run tests/lib/product.test.ts tests/lib/options.test.ts tests/api/script-route.test.ts` → FAIL (module missing / old messages).
- [ ] **Step 3: Implement**
  - `product.ts` as in the Interfaces block.
  - In `options.ts`, set `productName: z.string().trim().max(300)`.
  - `checkInputs` returns the two messages above. The no-input check comes first. It returns null when the project has a product, or when it has an idea and uses the `y_tuong` template.
  - The script route passes the parsed config.
  - Add to `templates.json`:
    `{ "id": "y_tuong", "name": "Ý tưởng tự do", "description": "Video ngắn lấy view từ một câu ý tưởng", "scriptGuidance": "Video ngắn lấy lượt xem: câu móc trong 1–2 giây đầu, mỗi cảnh một khoảnh khắc đẹp hoặc bất ngờ, kết có dư âm. Nếu có sản phẩm thì để nó xuất hiện tự nhiên trong cảnh, không quảng cáo lộ liễu." }`
- [ ] **Step 4: Run** the same command → PASS; then `npm test` → all green.
- [ ] **Step 5: Commit** `feat: optional product, idea template and input check`

### Task 2: Prompt builders honour the product mode

**Files:**
- Modify: `src/lib/project/prompts.ts`, `src/lib/project/flow.ts`, `src/lib/google/script.ts` (`shortenLongLines`)
- Test: `tests/lib/prompts.test.ts`, `tests/lib/flow.test.ts`, `tests/lib/script.test.ts`

**Interfaces:**
- Consumes: Task 1 `ProductCtx`, `legacyCtx`, `hasProduct`, `productLabel`, `promptMode`.
- Produces (new last optional parameter `p: ProductCtx = legacyCtx(c)` on each):
  - `buildScriptPrompt(c, t, now = new Date(), p?)`
  - `buildImagePrompt(s, c, globalStyle = "", p?)`
  - `buildVideoPrompt(s, c, audioMode, globalStyle = "", p?)`
  - `buildFlowPrompt(s, c, globalStyle, seconds, p?)`
  - new `buildFlowImagePrompt(s, c, globalStyle, p?): string`
  - new `joinFlowPrompts(prompts: (string | null)[]): string` → blocks `"Cảnh N\n<prompt>"` joined by a blank line, null entries skipped but numbering stays by position.
  - `export const FIXED_CONSTRAINT_NO_PRODUCT`
  - `generateScript(ai, config, template, refs, p?)` forwards `p` to `buildScriptPrompt` and `shortenLongLines`.

- [ ] **Step 1: Write failing tests**
  - **Byte-identical:** for `validConfig` (has a name), each builder called with no `p` and with `productCtx(validConfig, [{ kind: "product" }])` returns exactly the string captured from the current code. Capture it in the test via `toMatchInlineSnapshot()` written before the change.
  - **No product** (`productName: ""`, template `y_tuong`, idea set, no assets):
    - the script, image, video, Flow and Flow-image prompts contain no `/sản phẩm/i`;
    - the script prompt contains `"Ý tưởng: "` and `"lấy lượt xem"`;
    - with no character photos, the script prompt asks globalStyle to describe the character's "tuổi, dáng, tóc, trang phục";
    - the image prompt does not contain `"ảnh tham chiếu"`.
  - **Soft** (`y_tuong` + name "Váy hoa"): the script prompt contains "Váy hoa" and "xuất hiện tự nhiên", and does not contain "bán hàng".
  - **Photos, no name, sales template:** the prompt contains "sản phẩm trong ảnh tham chiếu" and no "Sản phẩm: ." (Review Focus 1).
  - **Name, no product photo:** the image prompt does not contain "sản phẩm trong ảnh tham chiếu".
  - `joinFlowPrompts(["a", null, "c"])` === `"Cảnh 1\na\n\nCảnh 3\nc"`.
  - `script.test.ts`: in no-product mode, the shorten-lines prompt (captured from the mocked client) contains no `giữ tên sản phẩm`.
- [ ] **Step 2: Run** `npx vitest run tests/lib/prompts.test.ts tests/lib/flow.test.ts tests/lib/script.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Mode `sales` takes the old code path verbatim, with `productLabel(p)` in place of `c.productName`.
  - **First line of the image prompt:**
    - product photos → old line;
    - else character photos → "…, dùng đúng nhân vật trong ảnh tham chiếu.";
    - else → no reference clause.
  - **Script prompt in `soft` and `none`:**
    - role line "Bạn là biên kịch video ngắn lấy lượt xem trên TikTok và Facebook tại Việt Nam.";
    - `Ý tưởng: ${idea}`;
    - skip the "Giá sốc" hook (`gia_soc`);
    - attachment line only when there are photos: "Ảnh đính kèm: ảnh nhân vật (nếu có) rồi ảnh sản phẩm." in soft, "Ảnh đính kèm: ảnh nhân vật." in none;
    - `soft` adds "Món hàng affiliate: ${label}. Cho món hàng xuất hiện tự nhiên trong ít nhất một cảnh; không giới thiệu, không kêu gọi mua trong lời thoại.";
    - when there are no character photos, the globalStyle instruction asks for a fixed description of the main character and any important animal or object (tuổi, dáng, tóc, trang phục, màu sắc), plus setting and light.
  - **Image, video and Flow prompts in `none`:** drop the product sentence and use `FIXED_CONSTRAINT_NO_PRODUCT`.
- [ ] **Step 4: Run** the same command → PASS; then `npm test` → green.
- [ ] **Step 5: Commit** `feat: prompts without a product and soft-sell idea mode`

### Task 3: Callers pass the real product context; caption modes

**Files:**
- Modify: `src/lib/google/caption.ts`, `src/lib/google/image.ts`, `src/lib/google/video.ts`, `src/lib/openrouter/video.ts`, `src/worker/handlers/context.ts`, `src/worker/handlers/script.ts`, `src/worker/handlers/scene-image.ts`, `src/worker/handlers/scene-video.ts`, `src/lib/project/status.ts`
- Test: `tests/lib/caption.test.ts`, `tests/api/studio-data.test.ts`

**Interfaces:**
- Consumes: Task 1 `productCtx`, `promptMode`; Task 2 builders, `buildFlowImagePrompt`.
- Produces:
  - `ProjectContext.product: ProductCtx` (built in `loadProjectContext` from assets).
  - `buildCaptionPrompt(config, scenes, now = new Date(), p = legacyCtx(config))`.
  - `generateCaption(ai, config, scenes, p?)`.
  - Scene DTO gains `flowImagePrompt: string | null`.

- [ ] **Step 1: Write failing tests**
  - `caption.test.ts`:
    - sales: string unchanged (inline snapshot captured before the change);
    - none: contains no `/sản phẩm/i` and no "link ở giỏ hàng";
    - soft: contains "link ở giỏ hàng/bio".
  - `studio-data.test.ts`:
    - a seeded idea project (no assets, `productName: ""`, `y_tuong`) has scenes whose `flowPrompt` and `flowImagePrompt` are non-null and contain no `/sản phẩm/i`;
    - a normal project's `flowPrompt` is unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/lib/caption.test.ts tests/api/studio-data.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
  - Caption in soft and none: "Viết caption đăng TikTok/Facebook bằng tiếng Việt cho video ngắn dưới đây."; date line; `Ý tưởng video: ${idea}` when set; "Caption tối đa 300 ký tự, gây tò mò, hợp nội dung, không dùng hashtag trong caption."; soft adds "Kết bằng một câu nhẹ mời xem món hàng, ví dụ “link ở giỏ hàng/bio”."; then the hashtag and dialogue lines unchanged.
  - `captionRender` loads `project.assets` to build the context.
  - Every worker handler and `status.ts` pass `productCtx(config, assets)`.
- [ ] **Step 4: Run** the same command → PASS; `npm test` → green.
- [ ] **Step 5: Commit** `feat: pass product context to every prompt; caption modes`

### Task 4: Offline and mock without photos

**Files:**
- Modify: `src/lib/project/offline.ts`, `src/lib/media/mock.ts`, `src/worker/handlers/script.ts`, `src/lib/google/caption.ts` (offline branch)
- Test: `tests/lib/offline.test.ts`, `tests/lib/mock-media.test.ts`

**Interfaces:**
- Consumes: Task 1 `ProductCtx`, `hasProduct`.
- Produces:
  - `offlineScript(c, p = legacyCtx(c))`
  - `offlineCaption(c, now = new Date(), p = legacyCtx(c))`
  - `mockSceneImage(refs, sceneIndex, aspect)` returns a plain frame when there are no photos.

- [ ] **Step 1: Write failing tests**
  - `offline.test.ts`:
    - no-product config with idea "cô gái dắt mèo đi dạo trên bãi biển" → `sceneCount` scenes, every description contains the idea, no `/sản phẩm/i` anywhere in script or caption, hashtags non-empty;
    - existing product test unchanged.
  - `mock-media.test.ts`: `mockSceneImage({ character: [], product: [] }, 0, "9:16")` resolves to a PNG of 1080×1920 (check with sharp metadata); "16:9" → 1920×1080 (Review Focus 5).
- [ ] **Step 2: Run** `npx vitest run tests/lib/offline.test.ts tests/lib/mock-media.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
  - `offlineScript` with no product:
    - description `` `${idea}, ${title.toLowerCase()}, phong cách …` ``;
    - neutral camera and action ("Trung cảnh", "Nhân vật di chuyển tự nhiên");
    - dialogue lines that do not name a product;
    - globalStyle from the idea.
  - `offlineCaption` with no product: idea-based caption; hashtags `["xuhuong", "fyp", "viral", "trending"]`.
  - Mock plain frame: `sharp({ create: { width, height, channels: 3, background } })`, background chosen from a small palette by `sceneIndex`.
- [ ] **Step 4: Run** → PASS; `npm test` → green.
- [ ] **Step 5: Commit** `feat: offline and mock modes work without photos`

### Task 5: "Tạo từ ý tưởng" API

**Files:**
- Create: `src/lib/project/idea.ts`, `src/app/api/projects/from-idea/route.ts`
- Test: `tests/lib/idea.test.ts`, `tests/api/from-idea.test.ts`

**Interfaces:**
- Consumes: Task 1 `IDEA_TEMPLATE_ID`, `ProjectConfigSchema`; existing `withUser`, `requireApiKey`, `enqueue`.
- Produces:
  - `ideaTitle(idea: string): string`: first line, whitespace collapsed; if longer than 60 chars, cut at the last space before 60 (or hard cut at 60 when there is none) and add "…".
  - `ideaConfig(input: { idea: string; sceneCount: number; aspectRatio: "9:16" | "16:9"; dialogue: boolean }): ProjectConfig`. Defaults: `templateId "y_tuong"`, `faceMode "lo_mat"`, `visualStyle "Vlog thực tế"`, `mood "Tự nhiên, điềm đạm"`, `productName ""`, `region "nam"`, `voice "nu"`, `voicePreset "nam-nu-chuan"`, `speechRate 1`, `speechMode "tu_nhien"`, `hook "auto"`, `videoProvider "google"`, `autoRetry 0`.
  - `POST /api/projects/from-idea`: body `{ idea: string (trim, 1..2000), sceneCount?: int 1..12 = 4, aspectRatio?: "9:16" | "16:9" = "9:16", dialogue?: boolean = false }` → `{ id }`.

- [ ] **Step 1: Write failing tests**
  - `idea.test.ts`:
    - `ideaTitle("cô gái dắt mèo")` === "cô gái dắt mèo";
    - a 200-char sentence → length ≤ 61 and ends with "…";
    - 120 chars with no spaces → length 61 and ends with "…" (Review Focus 4);
    - `ProjectConfigSchema.parse(ideaConfig({ idea: "x", sceneCount: 4, aspectRatio: "9:16", dialogue: false }))` succeeds.
  - `from-idea.test.ts`:
    - happy path → 200, project with the title, config `templateId "y_tuong"`, status "scripting", one queued `script` job;
    - empty idea → 400;
    - user without a Google key → 400 "Bạn chưa nhập API key" and **zero projects**;
    - no cookie → 401.
- [ ] **Step 2: Run** `npx vitest run tests/lib/idea.test.ts tests/api/from-idea.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The key check runs before any write. Then create the project with `ideaConfig`, set status `scripting`, and call `enqueue({ type: "script" })` exactly as the script route does.
- [ ] **Step 4: Run** → PASS; `npm test` → green.
- [ ] **Step 5: Commit** `feat: create a project from an idea`

### Task 6: Project page form and Studio sidebar rules

**Files:**
- Create: `src/components/NewIdeaForm.tsx`
- Modify: `src/app/du-an/page.tsx`, `src/components/studio/Sidebar.tsx`, `src/components/studio/MergePanel.tsx`
- Test: none new (UI). Verify by `npm run lint`, `npm run build`, and a browser check in the final review.

**Interfaces:**
- Consumes: Task 5 API; Task 1 `IDEA_TEMPLATE_ID`, `hasProduct`, `productCtx`.
- Produces: nothing other tasks use.

- [ ] **Step 1: Implement**
  - `NewIdeaForm` (client component), placed under the heading next to `NewProjectButton`:
    - textarea with placeholder "Ví dụ: cô gái 20 tuổi dắt con mèo đi dạo trên bãi biển", max 2000 chars;
    - number of scenes (select 1–12, default 4);
    - aspect ratio select (9:16 / 16:9);
    - checkbox "Có lời thoại", off by default;
    - button "Tạo từ ý tưởng" → POST → `router.push(`/du-an/${id}`)`, Vietnamese error shown inline, button disabled while sending.
  - `Sidebar`:
    - product name label gets "(tuỳ chọn)";
    - when `!hasProduct(productCtx(cfg, data.assets))`, every template except `y_tuong` is disabled, with the suffix " — cần tên hoặc ảnh sản phẩm", and the `gia_soc` hook option is hidden;
    - the stored value is never changed automatically.
  - `MergePanel`:
    - under the caption, the line "Video có người do A.I tạo — nhớ bật nhãn nội dung A.I khi đăng.";
    - when the project has no product photo, the CTA checkbox is disabled with the note "Cần ảnh sản phẩm".
- [ ] **Step 2: Run** `npm run lint` and `npm run build` → both succeed.
- [ ] **Step 3: Commit** `feat: idea form on the project page; sidebar product rules`

### Task 7: Flow images in the Studio

**Files:**
- Modify: `src/components/studio/SceneColumns.tsx` (per-scene button, `FlowBar`), `src/lib/project/flow.ts` (helper)
- Test: `tests/lib/flow.test.ts`

**Interfaces:**
- Consumes: Task 2 `joinFlowPrompts`, existing `assignClipsToScenes`; Task 3 scene DTO `flowImagePrompt`; existing `POST /api/scenes/[id]/upload` with `kind=image`.
- Produces: `planBulkUpload<F extends { name: string }>(files: F[], scenes: { id: string; index: number }[]): { pairs: { file: F; sceneId: string }[]; skipped: number }`

- [ ] **Step 1: Write failing test.** `planBulkUpload` with 5 files ("canh 10.png", "canh 2.png", "canh 1.png", "canh 3.png", "canh 4.png") and 4 scenes:
  - pairs scene 0 ↔ "canh 1.png", scene 1 ↔ "canh 2.png", …;
  - `skipped === 1` (Review Focus 3);
  - 2 files and 4 scenes → 2 pairs, skipped 0.
- [ ] **Step 2: Run** `npx vitest run tests/lib/flow.test.ts` → FAIL.
- [ ] **Step 3: Implement**
  - `planBulkUpload` on top of `assignClipsToScenes`.
  - Per scene, add "📋 Prompt ảnh Flow" next to "📋 Prompt Flow".
  - `FlowBar` adds three buttons:
    - "📋 Chép tất cả prompt ảnh" (`joinFlowPrompts` of `flowImagePrompt`);
    - "📋 Chép tất cả prompt video";
    - "↑ Tải nhiều ảnh từ Flow" (accept `image/*`, multiple). It uploads each pair in turn with `kind=image`, refreshes, and shows "Đã tải N ảnh" plus ", bỏ qua M ảnh thừa" when M > 0.
  - Update the FlowBar hint text to mention images.
- [ ] **Step 4: Run** → PASS; `npm test`, `npm run lint`, `npm run build` → green.
- [ ] **Step 5: Commit** `feat: Google Flow image prompts and bulk image upload`
