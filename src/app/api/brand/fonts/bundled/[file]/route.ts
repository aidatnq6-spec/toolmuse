import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { BUNDLED_FONTS, FONTS_DIR } from "@/lib/brand/fonts";
import { notFound } from "@/lib/http";

/** Public: the bundled font files, so the browser can preview kits. Only names from the bundled list are served. */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!BUNDLED_FONTS.some((f) => f.regular === file || f.bold === file)) return notFound();
  const bytes = await readFile(join(FONTS_DIR, file));
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "font/ttf", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
