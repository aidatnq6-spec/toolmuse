"use client";
import dynamic from "next/dynamic";

/** Client-only wrapper so three.js is fetched only on the office page (`ssr: false` isn't allowed in server components). */
export const OfficeLoader = dynamic(() => import("@/components/office/OfficeView"), {
  ssr: false,
  loading: () => <p className="p-6 text-sm text-muted">Đang dựng văn phòng…</p>,
});
