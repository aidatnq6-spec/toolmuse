"use client";
import { tileAt } from "@/components/review/sheet-tile";
import type { RenderDTO } from "@/lib/project/status";

type Sheet = NonNullable<RenderDTO["sheet"]>;

/** Moves the player to `t` and brings it into view. */
export function seekVideo(video: HTMLVideoElement | null, t: number) {
  if (!video) return;
  video.currentTime = t;
  video.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

/** 20 frames of the finished video in one picture; clicking a frame calls onSeek with that frame's time. */
export function ContactSheet({ sheet, onSeek }: { sheet: Sheet; onSeek: (t: number) => void }) {
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">Bảng khung hình</span>
        <a href={sheet.url} target="_blank" rel="noreferrer" className="text-xs text-accent underline">
          Xem ảnh lớn
        </a>
      </div>
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={sheet.url} alt="Bảng khung hình của video" className="w-full rounded-xl bg-black" />
        <button
          type="button"
          aria-label="Chọn khung để tua video"
          className="absolute inset-0 cursor-pointer rounded-xl bg-transparent"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            if (!r.width || !r.height) return;
            onSeek(tileAt(sheet, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
          }}
        />
      </div>
      <p className="text-xs text-muted">Bấm vào một khung để tua video tới đó</p>
    </div>
  );
}
