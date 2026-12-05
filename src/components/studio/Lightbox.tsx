"use client";
import { useEffect } from "react";

export type LightboxItem = { title: string; src: string; kind: "image" | "video" };

/** Full-screen preview of a scene image or video. Esc or × closes. */
export function Lightbox({ item, onClose }: { item: LightboxItem; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/85 p-4" onClick={onClose} role="dialog" aria-modal>
      <div className="flex w-full max-w-3xl items-center justify-between text-sm font-semibold text-white" onClick={(e) => e.stopPropagation()}>
        <span>{item.title}</span>
        <button onClick={onClose} className="rounded-full bg-white/10 px-3 py-1 text-lg leading-none" aria-label="Đóng">
          ×
        </button>
      </div>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[85vh] max-w-full">
        {item.kind === "video" ? (
          <video src={item.src} controls autoPlay playsInline className="max-h-[85vh] max-w-full rounded-xl" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.src} alt={item.title} className="max-h-[85vh] max-w-full rounded-xl object-contain" />
        )}
      </div>
    </div>
  );
}
