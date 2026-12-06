# Ghép chuyên nghiệp: loudness, Keytext, chuyển cảnh — design

Approved direction 2026-12-06 ("đồng ý hướng này"). Kaizen wave 1, drawn from the ABM "Edit video tự động"
course, buổi 1 (a video = visual layer: transitions, Subtext + Keytext; audio layer: voice, BGM, SFX).

## Intent

Videos Muse merges should sound even and look edited by a person, with **no change to how users work**:
they still press "Ghép thành video". Three changes to the render step only.

## Goals

1. **Loudness**: every render is normalised to -14 LUFS integrated, true peak -1.5 dBTP. Always on, no setting.
2. **Keytext**: 1–2 key phrases per scene appear big and highlighted, separate from the running subtitle,
   at roughly the moment they are spoken. New Ghép toggle "Từ khóa nhấn", default on, independent of
   the subtitle toggle.
3. **Transitions**: new Ghép option "Chuyển cảnh": Cắt thẳng (default, same output as today) · Hòa mờ ·
   Lướt ngang · Chớp trắng.

## Non-goals

- No database change, no new step, no keyword editing UI (chosen: option A — keywords are picked at render
  time from the final dialogue, never stored on the scene).
- No SFX, no brand kit, no project-config change (those are later waves).
- Already finished renders are not touched.

## Anti-goals

- A render must never fail because keyword picking failed.
- Keytext must never show a word that is not in the dialogue.
- Subtitles must not drift out of sync when transitions shorten the video.

## Approaches

- **Transitions** — chosen: replace the `concat` in `mergeScenes` with chained `xfade` (video) +
  `acrossfade` (audio) in the same filter graph; one encode. Rejected: pre-encoding each clip and joining
  afterwards (two encodes, twice as slow, extra quality loss).
- **Keytext drawing** — chosen: a second ASS style `Keytext` in the existing `subs.ass` (bundled Be Vietnam
  Pro, pop-in via `\t` scale). Rejected: ffmpeg `drawtext` (no animation, font handling redone).
- **Keyword source** — chosen (user, option A): one Gemini text call per render over all scenes' final
  dialogue, with a local rule-based fallback. Rejected: storing keywords on `Scene` at script time and
  letting users edit them (migration; stale when dialogue is edited).
- **Loudness** — chosen: single-pass `loudnorm` at the end of the audio chain. Two-pass would be more exact
  but needs a second full decode; single-pass is within ~1 LU, good enough for social platforms.

## Design

### Settings (`RenderSettingsSchema`, `src/lib/media/subtitles.ts`)

- `keytext: z.boolean().default(true)`
- `transition: z.enum(["cat", "hoa_mo", "luot", "chop"]).default("cat")`

Defaults keep old saved settings parsing. `MergePanel.tsx` gets the toggle and a `Segmented` control
(labels: "Cắt thẳng", "Hòa mờ", "Lướt ngang", "Chớp trắng"), sent with the other settings.

### Loudness (`src/lib/media/ffmpeg.ts`)

After music mixing (or `anull`): `loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000` → `[aout]`
(loudnorm resamples internally to 192 kHz, so resample back).

### Transitions (`src/lib/media/ffmpeg.ts`)

- Duration `T = 0.4 s` (Chớp trắng `0.3 s`), clamped to at most a third of the shortest scene; with one
  scene or `cat`, the current `concat` path is used unchanged.
- xfade types: `hoa_mo` → `fade`, `luot` → `slideleft`, `chop` → `fadewhite`. Offsets accumulate:
  `offset_i = sum(d_0..d_i) − (i+1)·T`. Audio uses `acrossfade=d=T` pairwise.
- The CTA card stays a hard cut (joined after speed-up as today).
- `mergeScenes` exports a helper giving each scene's start time on the merged timeline
  (`sceneStarts(durations, T)`), used by subtitles and keytext, and total-duration for progress
  subtracts `(n−1)·T`.

### Subtitles & Keytext (`src/lib/media/subtitles.ts`)

- `buildAss` takes per-scene start times (instead of summing durations) so transitions keep sync, plus
  optional per-scene keytexts.
- Keytext style: bold, ~1.6× the subtitle size, yellow `&H00D7FF&` with black outline, UPPERCASE, placed
  opposite the subtitles (subtitles `duoi`/`giua` → keytext upper third; `tren` → lower third), layer 1.
  Shown 1.2 s starting at the estimated spoken time (character position of the phrase within the scene's
  dialogue × scene duration), pop-in `\fscx80\fscy80\t(0,150,\fscx100\fscy100)`, short fade out.
  Two keytexts in one scene never overlap: the second starts after the first ends, or is dropped if it
  would run past the scene.
- The ASS file is built when subtitles **or** keytext are on; subtitle `Dialogue` lines only when
  subtitles are on. Muted scenes (`muteOnMerge`) get neither.

### Keyword picking (new `src/lib/media/keytext.ts`)

- `pickKeytexts(ai | null, scenes: string[]): Promise<string[][]>` — one Gemini call (`GEMINI_TEXT_MODEL`
  via `withModelFallback`, JSON schema: array of arrays of strings), prompt in Vietnamese: up to 2 short
  phrases (1–3 words, ≤ 24 characters) per scene that carry the selling point (numbers, prices, benefits,
  product name), copied exactly from the line.
- Every phrase is validated: must occur in that scene's dialogue (case-insensitive, Vietnamese-aware);
  otherwise dropped.
- Fallback when `MEDIA_MODE=offline`, no key, or any error (logged, never thrown): rule-based — first a
  number/price token (`\d`, `%`, `k`, `đ`, `triệu`…), else the longest word ≥ 4 letters; one per scene.
- `render.ts` calls it after silence analysis with progress text "Chọn từ khóa…", only when
  `settings.keytext` and some scene has dialogue.

## Left to the builder

- Exact xfade offsets with the speed-up (`setpts` after the joined stream, as today) — keep subtitle
  times divided by speed as now.
- Test coverage: `buildAss` timing with transitions, keytext placement/validation, fallback picker,
  filter-graph strings for each transition, and one real ffmpeg merge per transition in the existing
  ffmpeg tests.
