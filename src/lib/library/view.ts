/** How the template library shows its rows. Safe to import from client components. */

export type LibraryFilter = "all" | "footage" | "script" | "off";
export const FILTER_LABEL: Record<LibraryFilter, string> = { all: "Tất cả", footage: "Từ cảnh quay", script: "Từ kịch bản", off: "Đang tắt" };
type Filterable = { input: string; enabled: boolean };

/** "20261205-2240" (an upload stamp) → "05/12/2026 22:40"; "1.6.0" → "v1.6.0". */
export function versionLabel(version: string): string {
  const stamp = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(version);
  if (stamp) return `${stamp[3]}/${stamp[2]}/${stamp[1]} ${stamp[4]}:${stamp[5]}`;
  return /^\d+(\.\d+)*$/.test(version) ? `v${version}` : version;
}

/** The slug is worth showing only when the name is not just the slug again. */
export const showSlug = (name: string, slug: string) => name.trim().toLowerCase() !== slug.trim().toLowerCase();

const matches = (t: Filterable, f: LibraryFilter) => (f === "off" ? !t.enabled : t.input === f);

export function filterTemplates<T extends Filterable>(rows: T[], f: LibraryFilter): T[] {
  return f === "all" ? rows : rows.filter((t) => matches(t, f));
}

export function filterCounts(rows: Filterable[]): Record<LibraryFilter, number> {
  return { all: rows.length, footage: rows.filter((t) => matches(t, "footage")).length, script: rows.filter((t) => matches(t, "script")).length, off: rows.filter((t) => !t.enabled).length };
}
