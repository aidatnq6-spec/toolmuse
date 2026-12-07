# Bảng 20 khung hình Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every finished render gets a 20-frame contact sheet shown above "Duyệt trước khi đăng"; clicking a frame seeks the video.

**Architecture:** A new `render_sheet` job is enqueued wherever a `Render` becomes `done` (worker merge, Runner upload, MCP upload). The worker builds the JPEG with ffmpeg (`src/lib/media/sheet.ts`), uploads it, stores `Render.sheetKey`. The render DTO carries `sheet { url, cols, rows, times }`; a client component draws it and maps clicks to times.

**Tech Stack:** Next.js 15, Prisma/Postgres, pg-boss, ffmpeg, vitest, Tailwind v4.

**Spec:** docs/superpowers/specs/2026-12-07-bang-khung-hinh-design.md

## Global Constraints

- 20 frames at the middle of 20 equal slices: `times[i] = duration * (i + 0.5) / 20`.
- Portrait (height > width): 5 columns × 4 rows; otherwise 4 columns × 5 rows. Tile short side 216 px. JPEG quality ≈ 80 (`-q:v 4`).
- Label per tile "mm:ss" (floor of the time), Be Vietnam Pro from `assets/fonts`, white text on a dark translucent box, top-left corner.
- Key: `projectKey(userId, projectId, \`renders/${renderId}/sheet-${randomUUID()}.jpg\`)`.
- A failed `render_sheet` job never changes `Render.status`/`Project.status`, has no auto-retry, and needs no Google key.
- Copy: "Bảng khung hình", "Xem ảnh lớn", hint "Bấm vào một khung để tua video tới đó".
- Vitest from PowerShell only (`Set-Location D:\GitHub\toolmuse; npx vitest run …`). Never `npm run build` in the live folder; the controller builds in a separate worktree at the end.

## Review Focus

1. A very short video (< 2 s) or one whose duration ffprobe can't read → job fails quietly, render stays done, UI shows nothing — test in Task 1.
2. A render deleted (or project deleted) before the sheet job runs → job ends without error and without uploading — test in Task 1.
3. Re-merge: a new render gets its own sheet; the old render's sheet is not shown for the new one — DTO test in Task 2.
4. A user without a Google key (MEDIA_MODE=google) still gets sheets — test in Task 1.
5. Clicking the last tile seeks inside the video (time < duration) — unit test of the click→time mapping in Task 2.

---

### Task 1: Sheet job (DB, ffmpeg, worker, enqueue at all three sources)

**Files:**
- Modify: `prisma/schema.prisma` (`JobType.render_sheet`; `Job.renderId String?` → relation to `Render`, `onDelete: Cascade`; `Render.sheetKey String?`; `Render.sheetLayout Json?` = `{ cols, rows, times }`), new migration `npx prisma migrate dev --name render_sheet`
- Modify: `src/lib/jobs/queue.ts` (`JOB_TYPES` gains `render_sheet`; `enqueue` input gains `renderId?: string`)
- Create: `src/lib/media/sheet.ts`, `src/worker/handlers/render-sheet.ts`; register in `src/worker/registry.ts`
- Modify: `src/worker/runner.ts` (no Google key needed for `render_sheet`; failure → job failed only, no `failJobDomain` side effects on the render/project, no auto-retry), `src/worker/recovery.ts` if it maps types to domain objects
- Modify (enqueue after `done`): `src/worker/handlers/render.ts`, `src/app/api/runner/builds/[buildId]/result/route.ts`, `src/lib/mcp/tools.ts` (the upload-finish path near line 157)
- Test: `tests/lib/sheet.test.ts`, `tests/worker/render-sheet.test.ts`, plus an assertion in the existing render / runner-builds / mcp-tools tests that a `render_sheet` job is enqueued with the new `renderId`

**Interfaces:**
- Produces: `sheetLayout(width: number, height: number, duration: number): { cols: number; rows: number; times: number[] }` (pure)
- Produces: `makeSheet(videoPath: string, outPath: string): Promise<{ cols: number; rows: number; times: number[] }>` — probes, throws `Error` if duration < 2 s or unreadable
- Produces: `Render.sheetKey`, `Render.sheetLayout`; job `{ type: "render_sheet", userId, projectId, renderId }`

- [ ] **Step 1: Write failing tests**
  - `sheetLayout(1080, 1920, 20)` → `{ cols: 5, rows: 4, times[0]: 0.5, times[19]: 19.5 }`; `sheetLayout(1920, 1080, 20)` → `cols 4, rows 5`.
  - `makeSheet` on a 6 s 1080×1920 test clip (generate with ffmpeg `testsrc` in the test) → JPEG exists, ffprobe width = 5 × tile width, height = 4 × tile height (tile 216 × 384).
  - `makeSheet` on a 1 s clip → rejects.
  - handler: done render with an MP4 in s3rver → `sheetKey` set and object exists; render deleted before run → resolves, no object written; user without Google key → still succeeds; 1 s video → job `failed`, render still `done`, project status unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/lib/sheet.test.ts tests/worker/render-sheet.test.ts` → FAIL (modules missing)
- [ ] **Step 3: Implement** migration, `sheet.ts` (one ffmpeg call: `select`-free approach — seek per frame with `-ss` inputs or `fps`+`tile`; implementer's choice, labels via `drawtext` with the bundled font), handler (download MP4 to a temp dir, `makeSheet`, `putObject` `image/jpeg`, update `sheetKey` + `sheetLayout`, delete an older `sheetKey` object if any), runner changes, three enqueue points.
- [ ] **Step 4: Run** the new tests + `tests/worker/render.test.ts tests/api/runner-builds.test.ts tests/lib/mcp-tools.test.ts` → PASS; then full `npm test`, `npx tsc --noEmit`, `npm run lint`.
- [ ] **Step 5: Commit** `feat(review): 20-frame contact sheet for every finished render`

### Task 2: Show the sheet and seek on click

**Files:**
- Modify: `src/lib/project/status.ts` (`RenderDTO.sheet?: { url: string; cols: number; rows: number; times: number[] }`, built only when `sheetKey` and `sheetLayout` are set; layout read from `Render.sheetLayout`, because Mẫu dựng renders have no aspect in settings)
- Create: `src/components/review/ContactSheet.tsx` (props `{ sheet, onSeek(t: number) }`), exported pure helper `tileAt(sheet, xFrac, yFrac): number` (time of the tile under a click, fractions 0–1)
- Modify: `src/components/studio/MergePanel.tsx` (above the review box; keep a `ref` to the `<video>` at line ~228 and set `currentTime`), `src/components/build/BuildView.tsx` (same)
- Test: `tests/lib/contact-sheet.test.ts` (tileAt), DTO test in the existing status/project tests

**Interfaces:**
- Consumes: `Render.sheetKey`, `Render.sheetLayout` (Task 1)
- Produces: `RenderDTO.sheet`


- [ ] **Step 1: Write failing tests** — `tileAt({cols:5,rows:4,times}, 0.99, 0.99)` = `times[19]`; `tileAt(..., 0, 0)` = `times[0]`; `tileAt(..., 0.5, 0.3)` = `times[1*5+2]`; DTO: render with `sheetKey` + `sheetLayout` → `sheet.url` signed and `times.length === 20`; a newer render without a sheet → no `sheet`.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** DTO, component (image `w-full`, transparent click overlay, "Xem ảnh lớn" opens `sheet.url` in a new tab, hint text), wire into MergePanel and BuildView (both keep the video element ref; seeking also scrolls the player into view).
- [ ] **Step 4: Run** tests → PASS; full `npm test`, `npx tsc --noEmit`, `npm run lint`.
- [ ] **Step 5: Commit** `feat(review): show the contact sheet and seek the video from it`
