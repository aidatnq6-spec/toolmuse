# SFX in merged videos — design

Approved direction 2026-12-07 ("B, làm luôn đi"). Kaizen wave 2, part 2 (Brand Kit was part 1). From the ABM
"Edit video tự động" course, buổi 1: a video's audio layer is voice + BGM + SFX; Muse had voice and BGM only.

## Intent

Videos Muse merges should sound edited by a person: a whoosh on each scene change, a pop when a Keytext phrase
appears, a shimmer when the CTA end card appears. Users keep working the same way — they press "Ghép thành video";
one new switch in Ghép phim turns the sounds off.

## Goals

1. A bundled set of CC0 sounds ships with Muse (no licence risk, no credit required).
2. The merge job places them automatically at the moments it already knows: scene changes, Keytext appearances,
   the CTA card.
3. Each sound's sync point meets its moment (sound start = moment − sync offset).
4. "Hiệu ứng âm thanh" switch in Ghép phim, on by default.

## Non-goals

- User-uploaded SFX libraries, per-brand sounds, per-scene sound editing, a volume slider (later, if asked).
- SFX in Tạo Ảnh (stills) or Mẫu dựng builds (made outside the worker).
- Re-rendering finished videos.

## Anti-goals

- A merge must never fail because of SFX: a missing/unreadable sound file is skipped.
- Sounds must not bury the voice: they sit under it, and the existing loudnorm (−14 LUFS) still runs last.
- Switch off → the ffmpeg command is identical to today's.

## Approaches

- A. Synthesise sounds with ffmpeg (noise sweeps, sine pops): zero licence risk but sounds cheap.
- **B. Bundle a CC0 pack (chosen by the user).** Natural sounds, licence checked once.
- C. Users upload their own SFX: licence on them, but every user must prepare files. Possible later on top of B.

## Source (decided)

[wyzowl/sfx-kit](https://github.com/wyzowl/sfx-kit), CC0-1.0 (LICENSE checked; repo licence field `CC0-1.0`),
commit `92780e7ab0cdfb557497a988089c47f46e8c7412`. Each sound comes with a sync point (`sync.at`) and
`under_voiceover_db`. Seven files copied to `assets/sfx/` (converted to 16-bit 48 kHz WAV, 544 KB total) with
`assets/sfx/LICENSE-CC0.txt`:

| Moment | Sound | sync.at (s) | under_voiceover_db |
| --- | --- | --: | --: |
| Scene change, "Cắt thẳng" | whoosh-fast-soft | 0.099 | −2 |
| Scene change, "Hòa mờ" | whoosh-medium-soft | 0.229 | −2 |
| Scene change, "Lướt ngang" | whoosh-medium-medium | 0.209 | −3 |
| Scene change, "Chớp trắng" | whoosh-fast-hard | 0.092 | −4 |
| Keytext appears (alternate) | pop-medium-in / pop-large-in | 0.011 | −2 |
| CTA end card appears | shimmer-medium-bright | 0.011 | −3 |

## Placement (decided)

- Scene change i (i ≥ 1): moment = cut point for "cat"; for xfade transitions the middle of the transition
  (`sceneStarts[i] + t/2`). Times on the final timeline (divide by `speed`).
- Keytext: moment = when the phrase reaches full size (its start + 0.15 s, the POP animation), using the same times
  the ASS file uses — one shared function computes them, so sound and picture cannot drift.
- CTA: moment = start of the card (after the sped-up scenes).
- Pops alternate medium/large (counted over the pops kept) so repeated keytexts don't sound identical.
- A keytext pop within `POP_WHOOSH_GAP` (0.3 s) of a scene-change moment is dropped, so it never stacks on a whoosh.

## Mix (decided, builder may tune)

SFX events are delayed (`adelay`) and summed into one SFX bus, gain = `under_voiceover_db` + a global
`SFX_GAIN_DB` (start at −6 dB), mixed with the voice/clip audio (and CTA silence) before the music `amix`; loudnorm
stays last. The user tunes `SFX_GAIN_DB` by ear after the first real render.
The CTA shimmer uses `SFX_GAIN_DB` only (no under-voice cut): nobody speaks over the card.
A sound file that is missing or that ffprobe cannot read (checked once per path) is skipped with a warning; the merge
never fails for it, and with no usable sound the ffmpeg arguments are identical to sfx off.

## Setting

`RenderSettings.sfx: boolean` default `true` ("Hiệu ứng âm thanh" in MergePanel, next to Từ khóa nhấn /
Chuyển cảnh). Old saved settings parse with the default. No DB change.

## Left to the builder

Exact filter-graph shape, how the keytext time helper is shared between `subtitles.ts` and the SFX planner, test
shape (pure planner unit tests + one real-ffmpeg merge test).
