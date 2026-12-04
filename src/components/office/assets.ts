/** CC0 robot (Quaternius, via three.js examples). Null → code-built fallback figures. See public/office/LICENSES.md. */
export const CHARACTER_URL: string | null = "/office/robot.glb";

/**
 * Clip names inside robot.glb. "Sitting" is a static pose, so typing is added in code on top of it.
 * Idle agents cycle through the play clips.
 */
export const CLIPS = { work: "Sitting", play: ["Dance", "Wave", "ThumbsUp", "Jump"] } as const;
