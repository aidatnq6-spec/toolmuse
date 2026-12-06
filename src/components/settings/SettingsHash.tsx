"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { tabOfHash, type SettingsTab } from "@/lib/settings-tabs";

/** Old links like /cai-dat#may-dung: open the tab that holds that section. */
export function SettingsHash({ current }: { current: SettingsTab }) {
  const router = useRouter();
  useEffect(() => {
    const tab = tabOfHash(window.location.hash);
    if (tab && tab !== current) router.replace(`/cai-dat?muc=${tab}${window.location.hash}`);
  }, [current, router]);
  return null;
}
