"use client";
import { useCallback, useEffect, useState } from "react";
import type { ProjectStatusDTO } from "@/lib/project/status";
import { api } from "@/components/ui";
import { StepInputs } from "@/components/wizard/StepInputs";
import { StepConfig } from "@/components/wizard/StepConfig";
import { StepScript } from "@/components/wizard/StepScript";
import { StepScenes } from "@/components/wizard/StepScenes";
import { StepRender } from "@/components/wizard/StepRender";

const STEPS = ["Ảnh đầu vào", "Cấu hình", "Kịch bản", "Ảnh & video cảnh", "Ghép phim"] as const;
const busy = (s?: string) => s === "queued" || s === "running";

export function isWorking(d: ProjectStatusDTO): boolean {
  return (
    busy(d.scriptJob?.status) ||
    d.project.status === "scripting" ||
    d.scenes.some((s) => busy(s.imageStatus) || busy(s.videoStatus)) ||
    d.renders.some((r) => busy(r.status))
  );
}

function initialStep(d: ProjectStatusDTO): number {
  if (!d.assets.some((a) => a.kind === "product")) return 0;
  if (!d.project.configValid) return 1;
  if (!d.scenes.length) return 2;
  if (d.scenes.some((s) => s.videoStatus !== "done")) return 3;
  return 4;
}

export type StepProps = { data: ProjectStatusDTO; refresh: () => Promise<void>; next: () => void };

export function Wizard({ initial }: { initial: ProjectStatusDTO }) {
  const [data, setData] = useState(initial);
  const [step, setStep] = useState(() => initialStep(initial));
  const id = initial.project.id;

  const refresh = useCallback(async () => {
    setData(await api<ProjectStatusDTO>(`/api/projects/${id}`));
  }, [id]);

  const working = isWorking(data);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => refresh().catch(() => {}), 3000);
    return () => clearInterval(t);
  }, [working, refresh]);

  const props: StepProps = { data, refresh, next: () => setStep((s) => Math.min(s + 1, STEPS.length - 1)) };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{data.project.title}</h1>
        {working && <p className="mt-1 text-sm text-muted">Muse đang xử lý, trang tự cập nhật…</p>}
      </div>
      <ol className="flex gap-1 overflow-x-auto pb-1 text-sm">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button
              onClick={() => setStep(i)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 ${i === step ? "bg-accent text-accent-fg" : "bg-card text-muted hover:text-foreground"}`}
            >
              {i + 1}. {label}
            </button>
          </li>
        ))}
      </ol>
      {step === 0 && <StepInputs {...props} />}
      {step === 1 && <StepConfig {...props} />}
      {step === 2 && <StepScript {...props} />}
      {step === 3 && <StepScenes {...props} />}
      {step === 4 && <StepRender {...props} />}
    </div>
  );
}
