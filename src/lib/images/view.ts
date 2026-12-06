/** What one image card shows. Safe to import from client components. */
export type CardState = { picture: boolean; spinner: "queued" | "running" | null; error: string | null };

/**
 * A failed redraw or text edit keeps the previous picture on screen, so the reason is shown under it;
 * without a picture the reason takes its place.
 */
export function imageCardState(img: { status: string; url?: string; error?: string }): CardState {
  if (img.status === "queued" || img.status === "running") return { picture: false, spinner: img.status, error: null };
  const failed = img.status === "failed";
  return { picture: Boolean(img.url), spinner: null, error: failed ? (img.error ?? "Lỗi, vui lòng tạo lại") : null };
}
