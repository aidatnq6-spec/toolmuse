import * as opentype from "opentype.js";

/** A tiny font holding only .notdef and the glyphs a–z (no Vietnamese letters). */
export function latinOnlyFont(): Buffer {
  const glyph = (name: string, unicode?: number) =>
    new opentype.Glyph({ name, unicode, advanceWidth: 600, path: new opentype.Path() });
  const glyphs = [glyph(".notdef")];
  for (let c = 97; c <= 122; c++) glyphs.push(glyph(String.fromCharCode(c), c));
  const font = new opentype.Font({
    familyName: "LatinOnly",
    styleName: "Regular",
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });
  return Buffer.from(font.toArrayBuffer());
}

/** The Latin-only font with name ID 1 "Zzq SemiBold" and name ID 16 "Zzq", like a typographic-family font. */
export function typographicFamilyFont(): Buffer {
  const src = latinOnlyFont();
  const font = opentype.parse(src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength) as ArrayBuffer);
  const names = font.names as unknown as { windows: Record<string, Record<string, string>> };
  names.windows.fontFamily = { en: "Zzq SemiBold" };
  names.windows.preferredFamily = { en: "Zzq" };
  return Buffer.from(font.toArrayBuffer());
}
