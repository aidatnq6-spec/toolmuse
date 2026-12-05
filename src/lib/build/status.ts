/** A runner that has not called in for this long is shown as off. Heartbeats come every 30 s. */
export const ONLINE_WINDOW_MS = 90_000;

export const runnerOnline = (lastSeenAt: Date | null, now = new Date()) =>
  !!lastSeenAt && now.getTime() - lastSeenAt.getTime() <= ONLINE_WINDOW_MS;

export const RESTARTED = "Máy dựng khởi động lại giữa chừng, vui lòng gửi lại";
