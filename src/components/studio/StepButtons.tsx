"use client";
import type { StepState } from "@/lib/project/step-state";
import { Icon } from "@/components/icons";
import { Spinner } from "@/components/ui";

const STEPS = [
  { n: 1, label: "Lập kịch bản" },
  { n: 2, label: "Tạo ảnh các cảnh" },
  { n: 3, label: "Tạo video các cảnh" },
  { n: 4, label: "Ghép phim" },
] as const;

/** The four step buttons: done is green, the next one navy. */
export function StepButtons({ st, busy, onStep }: { st: StepState; busy: number | null; onStep: (n: 1 | 2 | 3 | 4) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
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
            className={`flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 text-left transition disabled:cursor-not-allowed lg:px-4 ${
              isNext ? "bg-accent text-accent-fg" : st.done[i] ? "bg-ok-soft text-ok" : "bg-card-2 text-muted"
            } ${enabled && !isNext ? "hover:ring-1 hover:ring-accent/60" : ""}`}
          >
            <span className="flex w-5 shrink-0 justify-center text-lg font-bold">{running ? <Spinner /> : st.done[i] ? <Icon name="check" className="size-5" /> : n}</span>
            <span className="min-w-0">
              <span className="block text-xs font-bold leading-tight lg:text-sm">{label}</span>
              <span className="text-xs">
                {[running ? "Đang làm" : st.done[i] ? "Xong" : isNext ? "Tiếp theo" : "", count && count[1] > 0 ? `${count[0]}/${count[1]}` : ""].filter(Boolean).join(" · ")}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
