/** "Kết quả": finished videos and image sets on one page, one tab each. Safe to import from client components. */
export type ResultTab = "video" | "anh";
export const RESULT_TAB_LABEL: Record<ResultTab, string> = { video: "Video", anh: "Ảnh" };

/** The tab from `?loai=`; Video unless it says anh. */
export function resultTab(param: string | string[] | undefined): ResultTab {
  return (Array.isArray(param) ? param[0] : param) === "anh" ? "anh" : "video";
}

export const resultHref = (tab: ResultTab) => (tab === "anh" ? "/ket-qua?loai=anh" : "/ket-qua");

/** Pages that belong to a menu item besides its own path: one image set opens from Kết quả. */
const ALSO: Record<string, string[]> = { "/ket-qua": ["/anh"] };

/** Is the menu item `href` the current one on `path`? */
export function navActive(href: string, path: string): boolean {
  return [href, ...(ALSO[href] ?? [])].some((p) => path === p || path.startsWith(`${p}/`));
}
