import { resolve } from "node:path";
import { CTA_SECONDS } from "@/lib/media/constants";
import type { RenderSettings } from "@/lib/media/subtitles";

export { KEYTEXT_POP_SECONDS } from "@/lib/media/subtitles";

/** CC0 sounds from wyzowl/sfx-kit (see assets/sfx/LICENSE-CC0.txt), 16-bit 48 kHz WAV. */
export const SFX_DIR = resolve(process.cwd(), "assets/sfx");

/** Global trim on every sound, tuned by ear: the sounds sit under the voice. */
export const SFX_GAIN_DB = -6;

export type SoundId =
  | "whoosh-fast-soft"
  | "whoosh-medium-soft"
  | "whoosh-medium-medium"
  | "whoosh-fast-hard"
  | "pop-medium-in"
  | "pop-large-in"
  | "shimmer-medium-bright";

/** `syncAt`: second inside the file where the sound "lands"; `underVoiceDb`: level that sits under a voice-over. */
export const SOUNDS: Record<SoundId, { file: string; syncAt: number; underVoiceDb: number }> = {
  "whoosh-fast-soft": { file: "whoosh-fast-soft.wav", syncAt: 0.099, underVoiceDb: -2 },
  "whoosh-medium-soft": { file: "whoosh-medium-soft.wav", syncAt: 0.229, underVoiceDb: -2 },
  "whoosh-medium-medium": { file: "whoosh-medium-medium.wav", syncAt: 0.209, underVoiceDb: -3 },
  "whoosh-fast-hard": { file: "whoosh-fast-hard.wav", syncAt: 0.092, underVoiceDb: -4 },
  "pop-medium-in": { file: "pop-medium-in.wav", syncAt: 0.011, underVoiceDb: -2 },
  "pop-large-in": { file: "pop-large-in.wav", syncAt: 0.011, underVoiceDb: -2 },
  "shimmer-medium-bright": { file: "shimmer-medium-bright.wav", syncAt: 0.011, underVoiceDb: -3 },
};

/** A keytext pop this close to a scene change is dropped: it would stack on the whoosh. */
export const POP_WHOOSH_GAP = 0.3;

export type SfxEvent = { sound: SoundId; /** start second on the final timeline */ at: number; gainDb: number };

const WHOOSH: Record<RenderSettings["transition"], SoundId> = {
  cat: "whoosh-fast-soft",
  hoa_mo: "whoosh-medium-soft",
  luot: "whoosh-medium-medium",
  chop: "whoosh-fast-hard",
};

export type SfxPlanInput = {
  /** Scene lengths before speed-up. */
  durations: number[];
  transition: RenderSettings["transition"];
  /** Overlap between scenes (transitionSeconds). */
  t: number;
  speed: number;
  /** Seconds, on the final timeline, when each keytext reaches full size (keytextTimes + KEYTEXT_POP_SECONDS). */
  keytextMoments: number[];
  /** Start of the CTA card on the final timeline, or null without one. */
  ctaStart: number | null;
};

/** Where each sound starts on the final timeline: moment minus the sound's sync point, never before 0. */
export function planSfx(input: SfxPlanInput): SfxEvent[] {
  const { durations, transition, t, speed, keytextMoments, ctaStart } = input;
  const events: SfxEvent[] = [];
  const add = (sound: SoundId, moment: number, underVoice = true) => {
    const s = SOUNDS[sound];
    events.push({ sound, at: Math.max(0, moment - s.syncAt), gainDb: (underVoice ? s.underVoiceDb : 0) + SFX_GAIN_DB });
  };

  // Scene start times, as sceneStarts() in ffmpeg.ts: neighbours overlap by t.
  let start = 0;
  const starts = durations.map((d) => {
    const s = start;
    start += d - t;
    return s;
  });
  const scenesEnd = (start + t) / speed;
  const videoEnd = scenesEnd + (ctaStart === null ? 0 : CTA_SECONDS);

  const cuts: number[] = [];
  for (let i = 1; i < durations.length; i++) {
    const moment = (t ? starts[i] + t / 2 : starts[i]) / speed;
    cuts.push(moment);
    add(WHOOSH[transition], moment);
  }
  // Alternation counts only the pops kept; pops near a cut are dropped.
  let kept = 0;
  for (const m of keytextMoments) {
    if (m >= videoEnd || cuts.some((c) => Math.abs(m - c) < POP_WHOOSH_GAP)) continue;
    add(kept++ % 2 === 0 ? "pop-medium-in" : "pop-large-in", m);
  }
  // Nobody speaks over the CTA card, so the shimmer gets no under-voice cut.
  if (ctaStart !== null) add("shimmer-medium-bright", ctaStart, false);
  return events.sort((a, b) => a.at - b.at);
}
