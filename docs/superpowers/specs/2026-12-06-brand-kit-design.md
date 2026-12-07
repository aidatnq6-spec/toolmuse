# Brand Kit (Thương hiệu) — design

Approved direction 2026-12-06 ("đồng ý hướng này"); builder-check answers 2026-12-06 ("1A, 2A"). Kaizen wave 2, part 1 (SFX is part 2, a separate design).
Source: ABM "Edit video tự động" buổi 1, §5.3 bước 2 — a brand identity (logo, colours, fonts) is what keeps
output from "smelling of AI".

## Intent

Users declare their brand once — logo, colours, fonts — and every video, Tạo Ảnh image and Mẫu dựng build uses
it without re-uploading. Several brands per account (agency/ABM staff working for many businesses); each
project/image set picks one. This is a foundation for later work: footage editing (#9), timeline export (#10)
and e-learning slides (#11) will read the same kit.

## Goals

1. **Brand kits per user**, managed in Cài đặt › Thương hiệu: create, edit, delete, mark one as default.
   A kit has: name; logo (PNG, transparent); 3 colours — **Màu chính** (primary), **Màu nhấn** (accent),
   **Màu chữ** (text on primary); 2 fonts — **Font tiêu đề** (heading) and **Font nội dung** (body).
2. **Fonts**: pick from a bundled list of OFL fonts with full Vietnamese, or upload a TTF/OTF. Uploads are
   checked on upload: if any Vietnamese letter is missing the upload is refused, naming the missing letters.
3. **Video projects**: a kit is chosen when the project is created (default kit preselected). At merge:
   - accent → Keytext colour and the TikTok-style highlighted subtitle line (today fixed yellow `&H00D7FF&`);
   - body font → subtitles; heading font → Keytext and the CTA end card;
   - primary + text colour → the CTA end card (band behind the text);
   - kit logo → corner logo, unless the project has its own uploaded logo (project logo wins).
4. **Tạo Ảnh**: the form gets a kit picker (default preselected). Overlay uses heading font for headline and
   subline; accent for the highlighted headline line (today yellow); primary/text colour for the `ad` subline box
   (today orange `&H00256CF0` with white text) and the `post` box (today translucent black); the kit logo unless
   the set has its own logo.
5. **Mẫu dựng**: the kit reaches the user's skill **as a hint, not a rule** (user: 1A). The skill always puts
   the kit logo on the video; it uses the kit colours/fonts only where its template does not fix its own look
   (approved styles such as Concept 02 or Podcast Đặng Tú keep theirs). The starter prompt says exactly that.
   - MCP `bat_dau_dung` gains optional `thuong_hieu` (kit name or id; omitted → default kit; `"khong"` → no kit;
     unknown → error listing the user's kit names).
   - Its answer and the Runner claim payload carry a "Thương hiệu" block: name, the 3 hex colours, heading/body
     font family names, presigned (1 h) URLs for the logo and each font file (bundled or uploaded). The starter
     prompt (`bat_dau_dung` text and `src/runner/prompt.ts`) tells the skill to use them.
6. **"Không dùng thương hiệu" is always a choice** (user: 1A): every kit picker (project creation, Studio
   "Đổi", /tao-anh) has it; APIs tell an absent `brandKitId` (→ default kit) from an explicit `null` (→ no kit).
7. **Every account may create kits and upload fonts** (user: 2A), at most **10 kits and 10 uploaded fonts** per
   user ("Tối đa 10 thương hiệu" / "Tối đa 10 font tải lên"). Trial and expired accounts included.
8. **Editing a kit applies to the next merge / image / build.** Finished renders and images do not change.

## Non-goals

- Voice, music or SFX per brand; sharing kits between accounts; logo variants (dark/light); more than 3 colours
  or 2 fonts; brand-aware script writing (prompts to Gemini) — later if wanted.
- No change to existing projects: they keep `brandKitId = null` and render exactly as today.

## Anti-goals

- A render or image must never fail or lose diacritics because of a kit: a missing logo/font file or deleted kit
  falls back to today's look (Be Vietnam Pro, yellow accent), logged, never thrown.
- Never accept a font that would render Vietnamese with missing glyphs.
- One user must never read another user's kit, logo or font (ownership checks like `getOwnedScene`).

## Approaches

- **Storage — chosen: projects reference a kit.** New `BrandKit` / `BrandFont` tables; `Project.brandKitId` and
  `ImageSet.brandKitId` (nullable, `onDelete: SetNull`); the kit is read at merge/image time, so edits apply next
  time. Rejected: copying the kit into project config at creation (edits would not reach existing projects,
  contrary to goal 6).
- **Font reading — chosen: `opentype.js`** to read the family name (needed for ASS `Fontname`) and check glyph
  coverage at upload. Rejected: user types the family name (typos silently fall back to another font); rendering
  a probe frame with ffmpeg and parsing the log (slow, version-dependent).
- **Bundled fonts — chosen: ship static Regular + Bold TTFs in `assets/fonts`** next to Be Vietnam Pro.
- **Mẫu dựng delivery — chosen: inside the existing `bat_dau_dung` answer and Runner claim payload.**
  Rejected: a separate `lay_thuong_hieu` MCP tool (a skill may forget to call it).

## Design

### Data (`prisma/schema.prisma`, one migration)

```prisma
model BrandKit {
  id          String   @id @default(cuid())
  userId      String   // relation to User, onDelete: Cascade
  name        String   // 1–60 chars, unique per user
  isDefault   Boolean  @default(false)   // at most one per user (enforced in code, in a transaction)
  logoKey     String?  // u/<userId>/brand/<kitId>/logo-<rand>.png
  primary     String   // "#RRGGBB"
  accent      String
  text        String
  headingFont String   // FontRef: "bundled:<file stem>" or "upload:<BrandFont.id>"
  bodyFont    String
  createdAt / updatedAt
  @@unique([userId, name])
}
model BrandFont {
  id         String @id @default(cuid())
  userId     String   // onDelete: Cascade
  family     String   // read from the file
  storageKey String   // u/<userId>/brand/fonts/<id>.<ttf|otf>
  fileName   String   // original name, for display
  createdAt
}
```
`Project.brandKitId String?` and `ImageSet.brandKitId String?` → `BrandKit` with `onDelete: SetNull`.
Keys use a new `brandKey(userId, ...)` helper next to `projectKey()`. Replacing a logo writes a new random key
and deletes the old one (as scenes do). Deleting a kit deletes its logo; deleting an uploaded font that a kit
still uses is refused ("Font đang dùng trong thương hiệu …"). The daily cleanup job does not touch brand files.

### Fonts (`src/lib/brand/fonts.ts`)

- `BUNDLED_FONTS`: Be Vietnam Pro (existing), Montserrat, Lexend, Nunito, Roboto Slab, Playfair Display, Oswald,
  Quicksand — each `{ id, family, regular: file, bold: file }` under `assets/fonts`, with their `OFL.txt`.
  Static instances, not variable fonts (libass and `drawtext` need a concrete file per weight).
- `VIETNAMESE_LETTERS`: the coverage set — a–z and A–Z plus the 134 non-ASCII Vietnamese letters (ă â đ ê ô ơ ư
  and every toned vowel, both cases): 186 characters.
- `inspectFont(buf): { family, missing: string[] }` via `opentype.js` (`charToGlyphIndex` → 0 means missing).
- Upload (`POST /api/brand/fonts`, multipart): `.ttf`/`.otf`, ≤ 5 MB, parse ok, `missing` empty; else
  `UserError` "Font thiếu chữ: ẵ, ỵ, …" (first 10). Uploaded fonts are single-weight; bold styling uses libass
  faux bold.
- `resolveFonts(kit | null, dir): Promise<{ heading: FontUse, body: FontUse }>` where
  `FontUse = { family: string, file: string }` — copies/downloads the files into the render work dir's `fonts/`
  and returns the family for ASS and the file path for `drawtext`. Any failure → Be Vietnam Pro.

### Kit resolution (`src/lib/brand/kit.ts`)

- `BrandLook = { primary, accent, text: string /* ASS &H00BBGGRR */; heading: FontUse; body: FontUse; logo: Buffer | null }`.
- `loadBrandLook(kitId | null, userId, dir): Promise<BrandLook | null>` — ownership checked, never throws;
  `null` for no kit or any failure. **The no-kit path is today's code unchanged** (yellow accent, orange `ad`
  box, translucent-black `post` box, Be Vietnam Pro), so output stays byte-identical — builder's call, recorded.
- `hexToAss("#F9B800") === "&H0000B8F9"`.

### Video (`render.ts`, `subtitles.ts`, `ffmpeg.ts`)

- `buildAss(..., look)` uses `look.body.family` for `Default`, `look.heading.family` + `look.accent` for
  `Keytext`, `look.accent` for the TikTok highlighted line. With no kit, output is byte-identical to today.
- CTA card: `drawtext fontfile=` heading font file; background `drawbox` in primary at 85% opacity behind the
  text band instead of the 40% black full-frame dim; text colour `look.text`. No kit → today's card exactly.
- Logo: `settings.logoAssetId` (project logo) wins; else kit logo when the "Logo shop ở góc video" option is on.
  MergePanel enables that option when either exists and labels the source ("Logo của thương hiệu …").
- The project's kit is shown in the Studio header with a "Đổi" menu (PATCH `brandKitId`).

### Tạo Ảnh (`overlay.ts`, `images` worker, `/tao-anh`)

`renderOverlay` takes an optional `BrandLook`. **"Gắn logo" toggle** on /tao-anh (my call, from the builder check:
otherwise every image of every set, thumbnails included, gets the default kit's logo): new
`ImageSet.useLogo Boolean @default(true)`, shown when the set has its own logo or the kit has one; `image_gen` and
`image_text` respect it. Font-width heuristic `CHAR_W = 0.56` is Be Vietnam Pro-specific:
for other fonts measure the text width with `opentype.js` advance widths so `fit()` never overflows.
`image_text` (re-run overlay) uses the set's current kit.

### Projects & sets creation

`POST /api/projects`, `/api/projects/from-idea`, `/api/image-sets`, MCP `bat_dau_dung` and Runner-created
builds accept optional `brandKitId`; absent → the user's default kit (null if they have none). A kit id that is
not the user's → 404-style `UserError` "Không tìm thấy thương hiệu".

### Settings UI (`/cai-dat`, new section "Thương hiệu")

List of kits (logo, 3 swatches, font names, ★ Mặc định), "+ Thêm thương hiệu", edit form with logo upload,
3 colour inputs (`<input type="color">` + hex text), 2 font selects (bundled list + uploaded fonts +
"Tải font riêng…"), live preview line "Giảm giá 50% hôm nay" in heading font/accent colour. The first kit a user
creates becomes default. Users without any kit see "Chưa có thương hiệu — Muse dùng kiểu mặc định".

### Bundled fonts for Mẫu dựng (my call, from the builder check)

Bundled fonts live in the app image, not S3, so they cannot be presigned. They are OFL (redistribution allowed),
so a public route `GET /api/brand/fonts/bundled/[file]` streams them from `assets/fonts` — file names whitelisted
from `BUNDLED_FONTS`, long cache headers. The brand block gives these absolute URLs; uploaded fonts and the logo
stay presigned (1 h). No deploy or R2 layout change.

## Constraints

- All user-facing text Vietnamese. Routes under `/api/brand/*` wrapped in `withUser()`.
- No `MEDIA_MODE` dependency: brand features work in google/mock/offline alike.
- Tests: real Postgres + s3rver as elsewhere; a test font missing letters (subset generated in the test with
  `opentype.js`) must be refused; every bundled font must pass `inspectFont` with `missing = []`.

## Left to the builder

- Where exactly the Studio shows/changes the kit; the API shape of `/api/brand/kits` (CRUD) and `/api/brand/fonts`.
- Choosing static font files (Google Fonts publishes static instances for all eight).
- How the starter prompt words the brand block for skills.
