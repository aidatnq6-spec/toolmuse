# Ghép chuyên nghiệp (loudness, Keytext, chuyển cảnh) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every merged video is loudness-normalised to -14 LUFS, can show 1–2 highlighted key phrases per scene, and can join scenes with a smooth transition — all inside the existing "Ghép phim" step.

**Architecture:** All changes live in the render path: `RenderSettingsSchema` gains two settings; `mergeScenes` (ffmpeg filter graph) gains `xfade`/`acrossfade` joins and a final `loudnorm`; `buildAss` gains per-scene start times and a `Keytext` style; a new `src/lib/media/keytext.ts` picks phrases (one Gemini call, rule-based fallback); `handleRender` wires them together; `MergePanel` shows two new controls. No DB change.

**Tech Stack:** TypeScript, Next.js 15 client component, ffmpeg filter_complex, ASS subtitles (libass), `@google/genai`, zod, vitest (real ffmpeg, real Postgres).

**Spec:** `docs/superpowers/specs/2026-12-06-ghep-chuyen-nghiep-design.md`

## Global Constraints

- Loudness: `loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000`, always on, no setting.
- New settings, with defaults so old saved settings parse: `keytext: z.boolean().default(true)`, `transition: z.enum(["cat", "hoa_mo", "luot", "chop"]).default("cat")`.
- Transition length `T = 0.4` s (`chop`: `0.3` s), clamped to at most one third of the shortest kept scene. xfade types: `hoa_mo` → `fade`, `luot` → `slideleft`, `chop` → `fadewhite`. `cat` or a single scene → today's `concat` path, unchanged output.
- CTA end card stays a hard cut.
- Keytext: ≤ 2 phrases per scene, each 1–3 words and ≤ 24 characters, must occur in that scene's dialogue; UPPERCASE (`vi-VN`), yellow `&H00D7FF&`, black outline, ~1.6× subtitle font size, layer 1, opposite the subtitles, shown 1.2 s with pop-in `\fscx80\fscy80\t(0,150,\fscx100\fscy100)` and a short fade out. Muted scenes (`muteOnMerge`) get no subtitles and no keytext.
- Keyword picking must never make a render fail.
- UI copy (Vietnamese, exact): "Từ khóa nhấn", "Chuyển cảnh", "Cắt thẳng", "Hòa mờ", "Lướt ngang", "Chớp trắng"; progress text "Chọn từ khóa…".
- Run vitest from **PowerShell** (`Set-Location D:\GitHub\toolmuse; npx vitest run …`), not Bash; dev Postgres on :5433 must be up.

## Review Focus

1. A very short scene (e.g. 0.5 s after silence trimming) with a transition — the transition must shrink so ffmpeg doesn't fail; test in Task 2.
2. Subtitles off, keytext on — the ASS file is still built, with keytext only; test in Task 3 and Task 5.
3. Gemini returns phrases not in the dialogue, wrong case, or garbage JSON — dropped / fallback; test in Task 4.
4. Transitions combined with speed-up and the CTA card — duration ≈ (Σd − (n−1)T)/speed + 2.5; test in Task 2.
5. Offline mode (`MEDIA_MODE=offline`, no key) — render succeeds with rule-based keytext and no Gemini call; test in Task 5.

---

### Task 1: Settings + loudness normalisation

**Files:**
- Modify: `src/lib/media/subtitles.ts:3-19` (`RenderSettingsSchema`)
- Modify: `src/lib/media/ffmpeg.ts:163-166` (audio tail)
- Test: `tests/lib/subtitles.test.ts`, `tests/lib/ffmpeg.test.ts`

**Interfaces:**
- Produces: `RenderSettings.keytext: boolean`, `RenderSettings.transition: "cat" | "hoa_mo" | "luot" | "chop"`; `measureLoudness(path: string): Promise<number>` exported from `ffmpeg.ts` (integrated LUFS via `ebur128`), used by tests.

- [ ] **Step 1: Write the failing tests**

In `subtitles.test.ts`, extend "accepts the new settings with their defaults":
```ts
expect(s({})).toMatchObject({ keytext: true, transition: "cat" });
expect(s({ transition: "chop" }).transition).toBe("chop");
expect(RenderSettingsSchema.safeParse({ transition: "zoom" }).success).toBe(false);
```
In `ffmpeg.test.ts`, new `describe("loudness")`:
```ts
it("normalises the merged audio to about -14 LUFS", async () => {
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=24:duration=4", "-f", "lavfi", "-i", "sine=frequency=440:duration=4,volume=0.05", "-shortest", "-pix_fmt", "yuv420p", p("quiet.mp4")]);
  await mergeScenes({ clips: [p("quiet.mp4")], settings, out: p("loud.mp4") });
  const lufs = await measureLoudness(p("loud.mp4"));
  expect(lufs).toBeGreaterThan(-16);
  expect(lufs).toBeLessThan(-12);
}, 120_000);
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/lib/subtitles.test.ts tests/lib/ffmpeg.test.ts`
Expected: FAIL (`keytext` undefined; `measureLoudness` not exported).

- [ ] **Step 3: Implement**

Add the two fields to `RenderSettingsSchema`. In `mergeScenes`, route both audio branches (music `amix` and `anull`) to an intermediate label, then `[...]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`. `measureLoudness` runs `-af ebur128 -f null -` and parses the last `I:\s+(-?[\d.]+) LUFS`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/lib/subtitles.test.ts tests/lib/ffmpeg.test.ts`
Expected: PASS (all existing tests too).

- [ ] **Step 5: Commit**

```bash
git add src/lib/media/subtitles.ts src/lib/media/ffmpeg.ts tests/lib/subtitles.test.ts tests/lib/ffmpeg.test.ts
git commit -m "feat(render): normalise loudness to -14 LUFS; add keytext/transition settings"
```

---

### Task 2: Transitions in `mergeScenes`

**Files:**
- Modify: `src/lib/media/ffmpeg.ts` (`mergeScenes` concat section, total-duration for progress)
- Test: `tests/lib/ffmpeg.test.ts`

**Interfaces:**
- Consumes: `RenderSettings.transition` (Task 1).
- Produces, exported from `ffmpeg.ts`:
  - `transitionSeconds(transition: RenderSettings["transition"], durations: number[]): number` — `0` for `cat` or fewer than 2 scenes; else `min(base, min(durations)/3)` with base 0.4 / 0.3 for `chop`.
  - `sceneStarts(durations: number[], t: number): number[]` — start of each scene on the merged (pre-speed) timeline: `start_i = Σ_{j<i} d_j − i·t`.
  - `MergeInput.durations?: number[]` is **not** added; `mergeScenes` computes kept durations itself as today.

- [ ] **Step 1: Write the failing tests**

```ts
describe("transitions", () => {
  it("computes transition length and clamps it for short scenes", () => {
    expect(transitionSeconds("cat", [2, 2])).toBe(0);
    expect(transitionSeconds("hoa_mo", [2])).toBe(0);
    expect(transitionSeconds("hoa_mo", [2, 2])).toBe(0.4);
    expect(transitionSeconds("chop", [2, 2])).toBe(0.3);
    expect(transitionSeconds("luot", [0.6, 2])).toBeCloseTo(0.2);
  });
  it("places scenes overlapping by the transition", () => {
    expect(sceneStarts([2, 3, 1], 0.4)).toEqual([0, 1.6, 4.2]);
    expect(sceneStarts([2, 3], 0)).toEqual([0, 2]);
  });
  for (const transition of ["hoa_mo", "luot", "chop"] as const)
    it(`merges with ${transition} and shortens by one transition per join`, async () => {
      const out = p(`tr-${transition}.mp4`);
      await mergeScenes({ clips: [p("a.mp4"), p("b.mp4")], settings: { ...settings, transition }, out });
      const t = transitionSeconds(transition, [2, 2]);
      const info = await probe(out);
      expect(info.duration).toBeGreaterThan(4 - t - 0.15);
      expect(info.duration).toBeLessThan(4 - t + 0.15);
      expect(info.hasAudio).toBe(true);
    }, 120_000);
  it("works with a very short trimmed scene, speed-up and the CTA card", async () => {
    await mergeScenes({
      clips: [p("speech.mp4"), p("b.mp4")], trim: [{ start: 0.8, end: 1.3 }, null],
      cta: { imagePath: p("product.png"), text: "Mua ngay" },
      settings: RenderSettingsSchema.parse({ transition: "hoa_mo", speed: 1.25 }), out: p("tr-short.mp4"),
    });
    const t = transitionSeconds("hoa_mo", [0.5, 2]);
    const d = (await probe(p("tr-short.mp4"))).duration;
    expect(d).toBeGreaterThan((0.5 + 2 - t) / 1.25 + 2.5 - 0.25);
    expect(d).toBeLessThan((0.5 + 2 - t) / 1.25 + 2.5 + 0.25);
  }, 120_000);
});
```
(Put the last test inside `describe("merge v2")` or after it, so `speech.mp4`/`product.png` exist.)

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/lib/ffmpeg.test.ts -t transition`
Expected: FAIL (`transitionSeconds` not exported).

- [ ] **Step 3: Implement**

When `t === 0`, keep the existing `concat` line exactly. Otherwise chain pairwise:
`[v0][v1]xfade=transition=<type>:duration=<t>:offset=<start_1>[x1]; [x1][v2]xfade=…:offset=<start_2>[x2] …` and `[a0][a1]acrossfade=d=<t>[y1]; [y1][a2]acrossfade=d=<t>[y2] …`, ending in `[vc][ac]` as today. Offsets are `sceneStarts(durations, t)[i]` formatted `toFixed(3)`. Progress `totalSec` subtracts `(n−1)·t` before dividing by speed.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/lib/ffmpeg.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/media/ffmpeg.ts tests/lib/ffmpeg.test.ts
git commit -m "feat(render): smooth transitions between scenes (xfade/acrossfade)"
```

---

### Task 3: `buildAss` — start times and Keytext

**Files:**
- Modify: `src/lib/media/subtitles.ts` (`buildAss`, new style line)
- Test: `tests/lib/subtitles.test.ts`

**Interfaces:**
- Consumes: `RenderSettings.keytext`, `RenderSettings.subtitles` (Task 1).
- Produces: `buildAss(scenes: AssScene[], settings: RenderSettings, aspect?: Aspect): string` with
  `export type AssScene = { dialogue: string; durationSec: number; start?: number; keytexts?: string[] }`.
  `start` defaults to the running sum of previous durations (today's behaviour). Subtitle `Dialogue` lines (style `Default`) only when `settings.subtitles`; keytext lines (style `Keytext`, layer 1) only when `settings.keytext`.

- [ ] **Step 1: Write the failing tests**

```ts
describe("buildAss start times and keytext", () => {
  const s = (over: Record<string, unknown>) => RenderSettingsSchema.parse({ subtitleStyle: "co_dien", ...over });
  const kt = (ass: string) => ass.split("\n").filter((l) => l.startsWith("Dialogue: 1,") && l.includes(",Keytext,"));

  it("uses explicit scene starts (transitions overlap scenes)", () => {
    const ass = buildAss([{ dialogue: "Một", durationSec: 2, start: 0 }, { dialogue: "Hai", durationSec: 2, start: 1.6 }], s({ keytext: false }));
    expect(dialogueEvents(ass)[1]).toContain("0:00:01.60,0:00:03.60");
  });
  it("shows a keytext upper-cased for 1.2 s at the moment it is spoken", () => {
    const ass = buildAss([{ dialogue: "Hôm nay giảm giá 50% cho mọi đơn", durationSec: 4, keytexts: ["giảm giá 50%"] }], s({}));
    const [line] = kt(ass);
    expect(line).toContain("GIẢM GIÁ 50%");
    // "giảm giá 50%" starts at char 8 of 32 → 1.0 s
    expect(line).toContain("0:00:01.00,0:00:02.20");
    expect(line).toContain(String.raw`\t(0,150,\fscx100\fscy100)`);
  });
  it("never overlaps two keytexts and drops one that would run past the scene", () => {
    const ass = buildAss([{ dialogue: "Mua một tặng một hôm nay thôi", durationSec: 2, keytexts: ["mua một", "tặng một", "thôi"] }], s({}));
    // "mua một" 0–1.2 s kept; "tặng một" (~0.55 s) overlaps → skipped; "thôi" (~1.72 s) would end past 2 s → dropped
    const lines = kt(ass);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("MUA MỘT");
  });
  it("writes keytext only when subtitles are off, and nothing when keytext is off", () => {
    const scene = { dialogue: "Giá chỉ 99k", durationSec: 3, keytexts: ["99k"] };
    const onlyKt = buildAss([scene], s({ subtitles: false }));
    expect(dialogueEvents(onlyKt).filter((l) => l.includes(",Default,"))).toHaveLength(0);
    expect(kt(onlyKt)).toHaveLength(1);
    expect(kt(buildAss([scene], s({ keytext: false })))).toHaveLength(0);
  });
  it("puts keytext opposite the subtitles", () => {
    const align = (pos: string) => buildAss([], s({ position: pos })).split("\n").find((l) => l.startsWith("Style: Keytext"))!.split(",")[18];
    expect(align("duoi")).toBe("8");
    expect(align("giua")).toBe("8");
    expect(align("tren")).toBe("2");
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/lib/subtitles.test.ts`
Expected: FAIL (no `Keytext` style).

- [ ] **Step 3: Implement**

Add `Style: Keytext` (bold, size `round(subtitle size × 1.6)`, primary `&H0000D7FF` i.e. yellow, black outline 6, shadow 2, alignment 8 or 2 per constraint, marginV `portrait ? 380 : 140`). Spoken time: index of the phrase in the dialogue, found with NFC + `toLocaleLowerCase("vi-VN")` on both sides, `start + durationSec × index / dialogue.length`; end `+1.2` s; skip if end > scene end or it overlaps the previous keytext's end. Text `escapeAss(phrase).toLocaleUpperCase("vi-VN")` prefixed with `{\fscx80\fscy80\t(0,150,\fscx100\fscy100)\fad(0,150)}`. All times divided by `settings.speed`, as subtitle lines are. Existing tests keep passing (keytexts absent → no keytext lines).

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/lib/subtitles.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/media/subtitles.ts tests/lib/subtitles.test.ts
git commit -m "feat(render): Keytext style in subtitles, explicit scene start times"
```

---

### Task 4: Keyword picker

**Files:**
- Create: `src/lib/media/keytext.ts`
- Test: `tests/lib/keytext.test.ts`

**Interfaces:**
- Produces:
  - `pickKeytexts(ai: GoogleGenAI | null, dialogues: string[]): Promise<string[][]>` — same length as `dialogues`; empty array for empty dialogue; never throws.
  - `ruleKeytext(dialogue: string): string[]` — 0 or 1 phrase.
  - `validKeytexts(dialogue: string, phrases: string[]): string[]` — keeps phrases that occur in the dialogue (NFC, `vi-VN` lower-case), are 1–3 words and ≤ 24 chars; returns the dialogue's own spelling; dedupes; max 2.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, it, expect, vi } from "vitest";
import { pickKeytexts, ruleKeytext, validKeytexts } from "@/lib/media/keytext";

const aiReturning = (text: string | Error) => ({ models: { generateContent: vi.fn(async () => { if (text instanceof Error) throw text; return { text }; }) } }) as never;

describe("validKeytexts", () => {
  it("keeps only phrases found in the line, in the line's spelling", () => {
    expect(validKeytexts("Hôm nay GIẢM GIÁ 50% nha", ["giảm giá 50%", "miễn phí", "nha"])).toEqual(["GIẢM GIÁ 50%", "nha"]);
  });
  it("drops long phrases and keeps at most two", () => {
    expect(validKeytexts("a b c d e f", ["a b c d", "a", "b", "c"])).toEqual(["a", "b"]);
  });
});
describe("ruleKeytext", () => {
  it("prefers a number or price", () => expect(ruleKeytext("Chỉ còn 99k hôm nay thôi")).toEqual(["99k"]));
  it("falls back to the longest word of 4+ letters", () => expect(ruleKeytext("Đẹp tuyệt vời luôn")).toEqual(["tuyệt"]));
  it("returns nothing for empty dialogue", () => expect(ruleKeytext("")).toEqual([]));
});
describe("pickKeytexts", () => {
  it("uses Gemini's phrases after validation", async () => {
    const out = await pickKeytexts(aiReturning(JSON.stringify([["siêu nhẹ", "bịa"], []])), ["Áo siêu nhẹ mặc mát", ""]);
    expect(out).toEqual([["siêu nhẹ"], []]);
  });
  it("falls back to rules on bad JSON, errors, or no client", async () => {
    const d = ["Giảm 30% hôm nay"];
    expect(await pickKeytexts(aiReturning("not json"), d)).toEqual([["30%"]]);
    expect(await pickKeytexts(aiReturning(Object.assign(new Error("x"), { status: 500 })), d)).toEqual([["30%"]]);
    expect(await pickKeytexts(null, d)).toEqual([["30%"]]);
  });
  it("fills a scene Gemini left empty with the rule pick", async () => {
    expect(await pickKeytexts(aiReturning(JSON.stringify([[]])), ["Chỉ 199k"])).toEqual([["199k"]]);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/lib/keytext.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

One `generateContent` via `withModelFallback(parseModelList(env.GEMINI_TEXT_MODEL), …)`, `responseMimeType: "application/json"`, `responseSchema` = array of arrays of strings. Prompt (Vietnamese): for each numbered line, up to 2 short phrases (1–3 words) carrying the selling point — numbers, prices, benefits, product name — copied exactly from the line; empty list for empty lines. Parse with zod `z.array(z.array(z.string()))`; then per scene `validKeytexts`, and if empty but dialogue non-empty → `ruleKeytext`. Any throw → all `ruleKeytext`, `console.warn`. Number token: `/\d[\d.,]*(%|k|đ|triệu|nghìn|ngàn)?/iu`, result trimmed.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/lib/keytext.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/media/keytext.ts tests/lib/keytext.test.ts
git commit -m "feat(render): pick keytext phrases with Gemini and a rule fallback"
```

---

### Task 5: Wire into the render handler

**Files:**
- Modify: `src/worker/handlers/render.ts:79-84`
- Test: `tests/worker/render.test.ts`

**Interfaces:**
- Consumes: `pickKeytexts` (Task 4), `transitionSeconds`, `sceneStarts` (Task 2), `AssScene` / `buildAss` (Task 3).

- [ ] **Step 1: Write the failing tests**

The default `generateContent` mock now serves two calls (keytext, then caption): make it answer by prompt —
```ts
generateContent.mockImplementation(async (req: { contents: string }) =>
  ({ text: req.contents.includes("Lời thoại video") ? JSON.stringify({ caption: "Dê nỉ xinh lắm nha", hashtags: ["tet", "#Tet", "trang tri tet"] }) : JSON.stringify([["lời"]]) }));
```
Fix "writes the caption before the render is marked done" so it records status only for the caption call (`req.contents.includes("Lời thoại video")`). Add:
```ts
it("asks Gemini for keytext once and still renders when that call fails", async () => {
  const { user, project } = await projectWithVideos(2);
  generateContent.mockImplementation(async (req: { contents: string }) => {
    if (!req.contents.includes("Lời thoại video")) throw Object.assign(new Error("x"), { status: 500 });
    return { text: JSON.stringify({ caption: "c", hashtags: [] }) };
  });
  await db.render.create({ data: { projectId: project.id, settings: { subtitles: false, keytext: true, transition: "hoa_mo" } } });
  const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
  await handleRender(job, { apiKey: "k" });
  const render = await db.render.findFirstOrThrow();
  expect(render.status).toBe("done");
  const out = join(dir, "kt.mp4");
  (await import("node:fs")).writeFileSync(out, await getObject(render.outputKey!));
  expect((await probe(out)).duration).toBeCloseTo(4 - 0.4, 0);
}, 120_000);
it("does not call Gemini for keytext when keytext is off", async () => {
  const { user, project } = await projectWithVideos(1);
  await db.render.create({ data: { projectId: project.id, settings: { keytext: false } } });
  const job = await db.job.create({ data: { userId: user.id, projectId: project.id, type: "render" } });
  await handleRender(job, { apiKey: "k" });
  expect(generateContent).toHaveBeenCalledTimes(1); // caption only
}, 120_000);
```
Offline: add a test with `vi.stubEnv("MEDIA_MODE", "offline")` (restore after) and `handleRender(job, { apiKey: undefined as never })` — expect `done` and `generateContent` not called. If `env` caches the parsed value, check how existing tests switch `MEDIA_MODE` (grep `MEDIA_MODE` in `tests/`) and do the same.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/worker/render.test.ts`
Expected: FAIL (duration 4 not 3.6; keytext call count).

- [ ] **Step 3: Implement**

After the silence loop: `t = transitionSeconds(settings.transition, durations)`, `starts = sceneStarts(durations, t)`. If `settings.keytext` and any non-muted dialogue: `report(10, "Chọn từ khóa…", true)` then `pickKeytexts(env.MEDIA_MODE === "offline" || !ctx.apiKey ? null : googleClient(ctx.apiKey), dialogues)` where muted scenes pass `""`. Build the ASS when `(settings.subtitles || settings.keytext)` and some dialogue exists, passing `{ dialogue, durationSec, start: starts[i], keytexts }`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/worker/render.test.ts tests/lib/caption.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/worker/handlers/render.ts tests/worker/render.test.ts
git commit -m "feat(render): keytext and transitions in the merge job"
```

---

### Task 6: Ghép phim controls

**Files:**
- Modify: `src/components/studio/MergePanel.tsx`

**Interfaces:**
- Consumes: the two settings (Task 1), accepted by `/api/projects/[id]/render` through `RenderSettingsSchema` unchanged.

- [ ] **Step 1: Implement**

Add `keytext: boolean` (default `true`) and `transition: "cat" | "hoa_mo" | "luot" | "chop"` (default `"cat"`) to `Settings` and the initial state; send both in `merge()`. Outside the `{s.subtitles && …}` block, after the subtitle rows: row "Từ khóa nhấn" with `Segmented` `OFF_ON`; after "Tốc độ": row "Chuyển cảnh" with `Segmented` options `[["cat","Cắt thẳng"],["hoa_mo","Hòa mờ"],["luot","Lướt ngang"],["chop","Chớp trắng"]]`.

- [ ] **Step 2: Verify**

Run: `npm run lint` and `npx tsc --noEmit`
Expected: no errors. Then, with dev (:3100) + worker running, merge a project once with "Hòa mờ" and keytext on, and watch the result: transitions visible, yellow keytext in the upper third, sound level even.

- [ ] **Step 3: Full test run**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add src/components/studio/MergePanel.tsx
git commit -m "feat(ui): Từ khóa nhấn and Chuyển cảnh in Ghép phim"
```
