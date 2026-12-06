/** The three channels Muse posts to. Safe to import from client components. */
export type Platform = "tiktok" | "facebook" | "youtube";
export const PLATFORMS: Platform[] = ["tiktok", "facebook", "youtube"];
export const PLATFORM_LABEL: Record<Platform, string> = { tiktok: "TikTok", facebook: "Fanpage", youtube: "YouTube" };
