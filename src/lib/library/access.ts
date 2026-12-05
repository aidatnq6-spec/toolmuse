/** Who may use the template library and the MCP gateway is decided by `libraryAccess` (src/lib/billing/entitlements.ts). */
export const NEED_SUB = "Cần thuê bao Muse để dùng tính năng này";
export const TRIAL_NO_PRIVATE = "Đang dùng thử: chưa tải được mẫu riêng. Mua gói để tải mẫu riêng.";
export const expiredMessage = (base: string) => `Thuê bao Muse đã hết hạn. Gia hạn tại ${base.replace(/\/$/, "")}/cai-dat#thue-bao`;
