"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectStatusDTO } from "@/lib/project/status";
import { stepState } from "@/lib/project/step-state";
import { api } from "@/components/ui";
import { ProjectTabs } from "@/components/studio/ProjectTabs";
import { Sidebar } from "@/components/studio/Sidebar";
import { SceneColumns } from "@/components/studio/SceneColumns";
import { MergePanel } from "@/components/studio/MergePanel";
import { BrandPicker } from "@/components/studio/BrandPicker";
import { Lightbox, type LightboxItem } from "@/components/studio/Lightbox";

export type StudioProps = {
  data: ProjectStatusDTO;
  refresh: () => Promise<void>;
  openLightbox: (item: LightboxItem) => void;
};

/** The single-screen Studio: steps on top, settings on the left, scenes and merge panel on the right. */
export function Studio({ initial, sceneSeconds }: { initial: ProjectStatusDTO; sceneSeconds: number }) {
  const [data, setData] = useState(initial);
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const mergeRef = useRef<HTMLDivElement>(null);
  const id = initial.project.id;

  const refresh = useCallback(async () => {
    setData(await api<ProjectStatusDTO>(`/api/projects/${id}`));
  }, [id]);

  const st = stepState(data);
  // Keep polling while a step runs or an approved video is still being posted.
  const posting = data.renders.some((r) => r.posts.some((p) => p.status === "queued" || p.status === "running"));
  const sheetPending = data.renders.some((r) => r.sheetPending);
  const working = st.running.some(Boolean) || posting || sheetPending;
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => refresh().catch(() => {}), 2500);
    return () => clearInterval(t);
  }, [working, refresh]);

  const props: StudioProps = { data, refresh, openLightbox: setLightbox };
  const showMerge = st.done[2] || data.renders.length > 0;

  return (
    <div className="max-lg:pb-48">
      <ProjectTabs project={{ id, title: data.project.title }} counts={st.counts} />
      <BrandPicker {...props} />
      {/* flex, not grid: a sticky grid item cannot leave its own row */}
      <div className="flex flex-wrap items-start gap-4">
        <Sidebar
          {...props}
          st={st}
          sceneSeconds={sceneSeconds}
          onMerge={() => mergeRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
        />
        <div className="w-full min-w-0 lg:w-0 lg:flex-1">
          {data.mockMedia && (
            <p className="mb-4 rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">
              {data.mediaMode === "offline"
                ? "Chế độ offline: kịch bản, caption theo mẫu; ảnh và video cảnh làm từ ảnh bạn tải lên. Không gọi Google, không tốn phí."
                : "Chế độ thử: ảnh và video cảnh được làm từ ảnh bạn tải lên (không gọi Google, không tốn phí)."}
            </p>
          )}
          <SceneColumns {...props} />
          {showMerge && (
            <div ref={mergeRef} id="ghep-phim" className="mt-4 scroll-mt-16 lg:scroll-mt-40">
              <MergePanel {...props} />
            </div>
          )}
        </div>
      </div>
      {lightbox && <Lightbox item={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
