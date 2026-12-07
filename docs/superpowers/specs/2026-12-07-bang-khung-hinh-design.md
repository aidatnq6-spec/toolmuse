# Bảng 20 khung hình (contact sheet) — short design

Approved 2026-12-07 ("duyệt thiết kế này"). Kaizen from ABM course buổi 2 (checkpoint "20 khung hình tiêu biểu").

## Intent
Reviewers see a whole video at a glance — subtitles covering a face, flat colour, a missing picture — before
approving, without watching it end to end. Timestamps on each frame prepare timestamp feedback (next Kaizen).

## Design (decided)
- **When:** whenever a `Render` reaches `done` from any source — worker merge (`render` handler), Runner upload
  (`/api/runner/builds/[buildId]/result`), MCP upload — enqueue a `render_sheet` job (`projectId` set). The worker
  downloads the MP4, makes the sheet with ffmpeg, uploads it, stores `Render.sheetKey`. A failed sheet job never
  changes the render's status (no `failJobDomain` for it, no auto-retry); the UI just shows no sheet.
- **Look:** 20 frames at the middle of 20 equal slices of the video. Portrait (h > w): 5 columns × 4 rows; landscape:
  4 × 5. Each tile ~ 216 px on its short side; a small "mm:ss" label in a corner (bundled Be Vietnam Pro, white on a
  dark translucent box). JPEG quality ~ 80.
- **Storage:** `projectKey(userId, projectId, "renders/<renderId>/sheet-<uuid>.jpg")`, swept by the existing
  30-day media cleanup with the video. New nullable column `Render.sheetKey` (migration `render_sheet`).
- **Where shown:** above the "Duyệt trước khi đăng" box in MergePanel and in the Mẫu dựng BuildView. Clicking a tile
  seeks the video player to that frame's time (layout: columns, rows, times derived from the video duration — send
  `sheet: { url, cols, rows, times }` in the render DTO). A button "Xem ảnh lớn" opens the image.
- **Copy:** "Bảng khung hình", "Xem ảnh lớn", hint "Bấm vào một khung để tua video tới đó".

## Non-goals
Sheets for renders made before this ships; automatic defect detection; sheets for Tạo Ảnh.

## Approaches
One sensible way: a separate job after `done` covers all three sources with one code path; making it inside the
merge only would miss Mẫu dựng uploads, and making it in the browser can't be shared or kept.
