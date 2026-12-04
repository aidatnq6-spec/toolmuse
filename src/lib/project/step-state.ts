import type { ProjectStatusDTO } from "@/lib/project/status";

export type Step = 1 | 2 | 3 | 4;
type Four = [boolean, boolean, boolean, boolean];

export type StepState = {
  /** The step the "TIẾP THEO" badge points at. */
  next: Step;
  done: Four;
  running: Four;
  counts: { images: [number, number]; videos: [number, number] };
};

const busy = (s?: string) => s === "queued" || s === "running";

/** State of the four sticky step buttons (① Lập kịch bản … ④ Ghép phim). Pure, so it is unit-tested. */
export function stepState(d: ProjectStatusDTO): StepState {
  const n = d.scenes.length;
  const images = d.scenes.filter((s) => s.imageStatus === "done").length;
  const videos = d.scenes.filter((s) => s.videoStatus === "done").length;
  const latest = d.renders[0];
  const done: Four = [n > 0, n > 0 && images === n, n > 0 && videos === n, latest?.status === "done" && !latest.expired];
  const running: Four = [
    d.project.status === "scripting" || busy(d.scriptJob?.status),
    d.scenes.some((s) => busy(s.imageStatus)),
    d.scenes.some((s) => busy(s.videoStatus)),
    busy(latest?.status),
  ];
  const firstOpen = done.findIndex((x) => !x);
  return {
    next: (firstOpen === -1 ? 4 : firstOpen + 1) as Step,
    done,
    running,
    counts: { images: [images, n], videos: [videos, n] },
  };
}
