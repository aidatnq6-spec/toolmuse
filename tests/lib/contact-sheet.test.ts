import { describe, it, expect } from "vitest";
import { tileAt } from "@/components/review/sheet-tile";

const times = Array.from({ length: 20 }, (_, i) => i * 3 + 1.5);
const sheet = { url: "http://x/s.jpg", cols: 5, rows: 4, times };

describe("tileAt", () => {
  it("maps the corners and the middle to the right tile time", () => {
    expect(tileAt(sheet, 0, 0)).toBe(times[0]);
    expect(tileAt(sheet, 0.99, 0.99)).toBe(times[19]);
    expect(tileAt(sheet, 0.5, 0.3)).toBe(times[1 * 5 + 2]);
  });
  it("stays inside the grid at the exact edges and outside it", () => {
    expect(tileAt(sheet, 1, 1)).toBe(times[19]);
    expect(tileAt(sheet, -0.2, -1)).toBe(times[0]);
  });
  it("works for the landscape 4x5 layout", () => {
    expect(tileAt({ ...sheet, cols: 4, rows: 5 }, 0.99, 0.5)).toBe(times[2 * 4 + 3]);
  });
});
