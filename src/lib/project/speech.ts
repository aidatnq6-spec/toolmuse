/**
 * Speaking budget per scene, so a clip never has to swallow the end of its line ("nuốt chữ").
 * Pure (no env) so the Studio can count live in the browser too.
 */

/** Normal Vietnamese speech is about 3.5 syllables a second at rate 1. */
const SYLLABLES_PER_SECOND = 3.5;
/** Lines may fill 85% of the clip; the rest is breathing room at the start and end. */
const FILL = 0.85;

/** Most syllables one scene's line may have, for a clip of `seconds` at speech `rate`. */
export const speechBudget = (seconds: number, rate: number) => Math.round(seconds * SYLLABLES_PER_SECOND * rate * FILL);

/** Vietnamese is written one syllable per space-separated word; punctuation-only tokens don't count. */
export const countSyllables = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export const overBudget = (text: string, budget: number) => countSyllables(text) > budget;
