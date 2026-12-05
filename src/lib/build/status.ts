/** A runner that has not called in for this long is shown as off. Heartbeats come every 30 s. */
export const ONLINE_WINDOW_MS = 90_000;

export const runnerOnline = (lastSeenAt: Date | null, now = new Date()) =>
  !!lastSeenAt && now.getTime() - lastSeenAt.getTime() <= ONLINE_WINDOW_MS;

export const RESTARTED = "Máy dựng khởi động lại giữa chừng, vui lòng gửi lại";

export const CANCELLED = "Đã dừng theo yêu cầu";
export const LOG_LINES = 200;
export const LOG_LINE_CHARS = 300;

/** `log` plus `more`, each line cut to LOG_LINE_CHARS, keeping the last LOG_LINES. */
export const appendLog = (log: string[], more: string[]) => [...log, ...more.map((l) => l.slice(0, LOG_LINE_CHARS))].slice(-LOG_LINES);
