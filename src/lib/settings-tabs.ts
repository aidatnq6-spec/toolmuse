/** Cài đặt is split into tabs; old #section links still land on the right one. Safe to import from client components. */
export type SettingsTab = "tai-khoan" | "khoa-api" | "dang-tu-dong" | "thuong-hieu" | "dung-theo-mau";
export const SETTINGS_TAB_LABEL: Record<SettingsTab, string> = {
  "tai-khoan": "Tài khoản",
  "khoa-api": "Khóa API",
  "dang-tu-dong": "Đăng tự động",
  "thuong-hieu": "Thương hiệu",
  "dung-theo-mau": "Dựng theo mẫu",
};

/** Section anchor → the tab that holds it. */
const SECTION_TAB = {
  "thue-bao": "tai-khoan",
  "khoa-google": "khoa-api",
  "khoa-openrouter": "khoa-api",
  "dang-tu-dong": "dang-tu-dong",
  "thuong-hieu": "thuong-hieu",
  "ket-noi-claude": "dung-theo-mau",
  "mau-cua-toi": "dung-theo-mau",
  "may-dung": "dung-theo-mau",
} as const satisfies Record<string, SettingsTab>;
export type SettingsSection = keyof typeof SECTION_TAB;

export function settingsTab(param: string | string[] | undefined): SettingsTab {
  const v = Array.isArray(param) ? param[0] : param;
  return v && v in SETTINGS_TAB_LABEL ? (v as SettingsTab) : "tai-khoan";
}

/** "#may-dung" → "dung-theo-mau"; null for an unknown or empty hash. */
export function tabOfHash(hash: string): SettingsTab | null {
  const id = hash.replace(/^#/, "");
  return id in SECTION_TAB ? SECTION_TAB[id as SettingsSection] : null;
}

export const tabHref = (tab: SettingsTab) => (tab === "tai-khoan" ? "/cai-dat" : `/cai-dat?muc=${tab}`);

/** A link to one section, opening its tab. */
export const settingsHref = (section: SettingsSection) => `/cai-dat?muc=${SECTION_TAB[section]}#${section}`;
