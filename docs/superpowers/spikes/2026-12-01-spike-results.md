# Spike results — 2026-12-01 (round 1)

Key: owner's AI Studio key (••••UdDg). Scripts: `spike/models.ts`, `spike/probe.ts`, `spike/image-probe.ts`.

## Findings
| Check | Result |
|---|---|
| Models listed | 28. Text: gemini-2.5…3.8-flash, gemini-4-*; image: gemini-3.1-flash-image, gemini-3-pro-image, gemini-nano-banana-2.1, gemini-3.1-flash-lite-image. **No Veo, no TTS model listed.** |
| Veo (`veo-3.x-*`) | 404 "Model is not found" |
| Text JSON, Vietnamese Saigon dialogue | **gemini-3.5-flash OK** (4.3 s, natural: "cưng xỉu luôn á chèn… liền nghen"). gemini-3.8-flash: 503 high demand at test time. gemini-2.5-flash: 404 "no longer available to new users". |
| Image models | **429 quota exceeded** (quota 0) on both tested models |

## Conclusion
The key's project is on the **free tier**: text works, image generation has no quota, Veo/TTS are not exposed.
Billing must be enabled on the key's Google Cloud project (AI Studio → Set up billing) before image/video can be evaluated.

## Decisions so far
- `GEMINI_TEXT_MODEL=gemini-3.5-flash` (re-test 3.8-flash later; it is Google's recommended default).
- `GEMINI_IMAGE_MODEL=gemini-3.1-flash-image` provisional — compare with gemini-3-pro-image / nano-banana-2.1 once billing is on.
- `VEO_MODEL`, `GEMINI_TTS_MODEL`, `AUDIO_MODE`, `SCENE_SECONDS`: **pending round 2** (after billing + owner's 2 character + 2 product photos).

## Product note
Free-tier keys silently lack image/video. Muse should check this when a key is saved and tell the user to enable billing (today it only says the key is valid).
