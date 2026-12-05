"use client";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Lightbox } from "@/components/studio/Lightbox";

/** "Video mới nhất" on the projects page: a still that opens the player, and the download. */
export function LatestVideo({ title, src, downloadUrl }: { title: string; src: string; downloadUrl: string }) {
  const [watching, setWatching] = useState(false);
  return (
    <section className="panel p-5">
      <h2 className="mb-3 text-base font-bold">Video mới nhất</h2>
      <div className="flex items-center gap-4">
        <button type="button" aria-label={`Xem ${title}`} onClick={() => setWatching(true)} className="relative h-48 w-27 shrink-0 overflow-hidden rounded-xl bg-accent">
          <video src={`${src}#t=0.5`} muted playsInline preload="metadata" className="size-full object-cover" />
          <span className="absolute inset-0 m-auto flex size-11 items-center justify-center rounded-full bg-black/60 text-white">
            <Icon name="play" className="size-5" />
          </span>
        </button>
        <div className="min-w-0">
          <p className="mb-3 font-bold [overflow-wrap:anywhere]">{title}</p>
          <a href={downloadUrl} className="inline-flex min-h-10 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">
            Tải video
          </a>
        </div>
      </div>
      {watching && <Lightbox item={{ title, src, kind: "video" }} onClose={() => setWatching(false)} />}
    </section>
  );
}
