import type { BuildStatus } from "@/generated/prisma/client";

/** How a build's state reads in the project list and on its page. */
export const BUILD_STATUS: Record<BuildStatus, { label: string; cls: string }> = {
  queued: { label: "Chờ máy dựng", cls: "bg-warn-soft text-warn" },
  running: { label: "Đang dựng", cls: "bg-accent/10 text-accent" },
  done: { label: "Đã dựng xong", cls: "bg-ok-soft text-ok" },
  failed: { label: "Dựng lỗi", cls: "bg-danger-soft text-danger" },
  cancelled: { label: "Đã dừng", cls: "bg-card-2 text-muted" },
};
