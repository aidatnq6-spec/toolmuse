# OpenRouter fallback for images and videos — design

Approved 2026-12-06 ("duyệt thiết kế này").

## Intent

A free Google AI Studio key writes text but is refused for image models (429, shown as "Hết hạn mức Google").
The user has an OpenRouter key. When Google cannot make an image or video, Muse should make it on
OpenRouter automatically instead of stopping at the error.

## Goals

- Automatic fallback, no user action, for three things: Tạo Ảnh images (`image_gen`), project scene
  images (`scene_image`), scene videos (`scene_video` with `videoProvider: "google"`).
- Fallback triggers on Google errors that OpenRouter can get around: quota (429 → `KeyError("quota")`),
  invalid/refused key (`KeyError("invalid")`), no credit (`MSG.noCredit`), model unavailable (`MSG.noModel`).
- Only when the user has saved an OpenRouter key; otherwise the Google error stands, unchanged.
- If OpenRouter also fails, the user sees OpenRouter's error (e.g. "Tài khoản OpenRouter hết tiền…").
- Results made on OpenRouter carry a small "Tạo bằng OpenRouter" note so the user knows what was billed.

## Non-goals

- No fallback for content blocks (OpenRouter runs Google's models too, same block) or for "busy"/network
  errors (auto-retry already covers them).
- Script, ideas, caption stay on Google (they work on a free key).
- No fallback in `MEDIA_MODE` mock/offline (no Google call there).
- Projects that already chose `videoProvider: "openrouter"` are unchanged.

## Approaches

- **A. Automatic fallback inside the worker handlers (chosen).** One helper tries Google, checks the error,
  re-runs on OpenRouter. Matches "tự động".
- B. A per-user setting "nguồn tạo ảnh/video" — rejected: the user asked for automatic.

## How

- `src/lib/openrouter/image.ts`: image generation through OpenRouter Chat Completions
  (`POST /api/v1/chat/completions`, `modalities: ["image","text"]`, `image_config.aspect_ratio`), reference
  photos as `image_url` data URLs, answer image at `choices[0].message.images[0].image_url.url` (data URL).
  Model from env `OPENROUTER_IMAGE_MODEL`, default `google/gemini-2.5-flash-image`. Errors mapped like
  the video module (no raw provider text).
- `src/lib/openrouter/fallback.ts`: `canFallBack(err)` and `withOpenRouterFallback(userId, google, openrouter)`
  returning the result and which provider made it.
- Schema: `Scene.imageVia`, `Scene.videoVia`, `GeneratedImage.via` (nullable string, `"openrouter"` when the
  fallback made it, null otherwise; reset on every new result).
- UI: the note under the image/video in the Studio scene card and on the Tạo Ảnh image card.

## Cost note

OpenRouter bills: ~0.04 USD per image, Veo 3.1 Lite 0.05 USD/s.
