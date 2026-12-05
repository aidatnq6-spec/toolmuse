/** What a new video is made from: the cards on "Tạo Video". */
export type Source = "idea" | "article" | "reference" | "template" | "blank";

export const SOURCE_PARAM = "nguon";

const SLUGS: Record<Source, string> = { idea: "y-tuong", article: "bai-viet", reference: "video-mau", template: "mau-dung", blank: "tu-lam" };

export const SOURCES: { source: Source; label: string; hint: string; from: string }[] = [
  { source: "idea", label: "Ý tưởng", hint: "Một câu mô tả là đủ, Muse viết kịch bản", from: "Từ ý tưởng" },
  { source: "article", label: "Bài viết", hint: "Dán bài hoặc link, biến thành video có lời đọc", from: "Từ bài viết" },
  { source: "reference", label: "Video mẫu", hint: "Làm theo nhịp và bố cục của một video có sẵn", from: "Từ video mẫu" },
  { source: "template", label: "Mẫu dựng", hint: "Dựng theo mẫu đã duyệt, trên máy dựng", from: "Mẫu dựng" },
  { source: "blank", label: "Tự làm từ đầu", hint: "Dự án trống, tự tải ảnh và viết từng cảnh", from: "Tự làm" },
];

export const sourceHref = (s: Source) => `/tao-video?${SOURCE_PARAM}=${SLUGS[s]}`;

/** Unknown or missing values fall back to "idea". */
export const sourceFromParam = (value: string | null | undefined): Source =>
  (Object.keys(SLUGS) as Source[]).find((s) => SLUGS[s] === value) ?? "idea";

/** Where an existing project started, read from its config (a sample video may be an uploaded asset instead of a link). */
export function projectSource(config: unknown, hasReferenceVideo: boolean, isBuild = false): Source {
  if (isBuild) return "template";
  const c = (config && typeof config === "object" ? config : {}) as Record<string, unknown>;
  if (c.article || c.articleUrl) return "article";
  if (c.referenceUrl || hasReferenceVideo) return "reference";
  return typeof c.idea === "string" && c.idea.trim() ? "idea" : "blank";
}

export const sourceLabel = (s: Source) => SOURCES.find((x) => x.source === s)!.from;
