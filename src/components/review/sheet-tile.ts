/** Time (seconds) of the tile under a click, from the click's position as fractions 0–1 of the sheet image. */
export function tileAt(sheet: { cols: number; rows: number; times: number[] }, xFrac: number, yFrac: number): number {
  const clamp = (n: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(n)));
  const col = clamp(xFrac * sheet.cols, sheet.cols);
  const row = clamp(yFrac * sheet.rows, sheet.rows);
  return sheet.times[Math.min(sheet.times.length - 1, row * sheet.cols + col)];
}
