"use client";
import type { StepState } from "@/lib/project/step-state";
import { Spinner } from "@/components/ui";

const STEPS = [
  { n: 1, label: "Lập kịch bản" },
  { n: 2, label: "Tạo ảnh tất cả cảnh" },
  { n: 3, label: "Tạo video tất cả cảnh" },
  { n: 4, label: "Ghép phim" },
] as const;

/** The four sticky step buttons at the bottom of the settings column. */
export function StepButtons({ st, busy, onStep }: { st: StepState; busy: number | null; onStep: (n: 1 | 2 | 3 | 4) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 lg:flex lg:flex-col">
      {STEPS.map(({ n, label }) => {
        const i = n - 1;
        const isNext = st.next === n && !st.done[i];
        const running = st.running[i] || busy === n;
        const count = n === 2 ? st.counts.images : n === 3 ? st.counts.videos : null;
        const enabled = n === 1 || st.done[n - 2] || (n === 4 && st.done[2]) || (n === 3 && st.counts.images[0] > 0);
        return (
          <button
            key={n}
            disabled={!enabled || running}
            onClick={() => onStep(n)}
            className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold lg:px-3 lg:py-2.5 lg:text-sm transition disabled:cursor-not-allowed ${
              isNext ? "bg-accent text-accent-fg" : st.done[i] ? "bg-card-2 text-foreground" : "bg-card-2/60 text-muted"
            } ${enabled && !isNext ? "hover:ring-1 hover:ring-accent/60" : ""}`}
          >
            <span
              className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs ${
                st.done[i] ? "bg-ok text-ok-fg" : isNext ? "bg-accent-fg text-accent" : "bg-white/10"
              }`}
            >
              {running ? <Spinner /> : st.done[i] ? "✓" : n}
            </span>
            <span className="flex-1">{label}</span>
            {count && count[1] > 0 && (
              <span className={`text-xs ${isNext ? "text-accent-fg/70" : "text-muted"}`}>
                {count[0]}/{count[1]}
              </span>
            )}
            {isNext && <span className="hidden rounded bg-accent-fg/15 px-1.5 py-0.5 text-[10px] font-bold sm:inline">TIẾP THEO</span>}
          </button>
        );
      })}
    </div>
  );
}
