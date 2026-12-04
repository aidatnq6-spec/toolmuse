"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectStatusDTO } from "@/lib/project/status";
import { stepState } from "@/lib/project/step-state";
import { api } from "@/components/ui";
import { ProjectTabs } from "@/components/studio/ProjectTabs";
import { Sidebar } from "@/components/studio/Sidebar";
import { SceneColumns } from "@/components/studio/SceneColumns";
import { MergePanel } from "@/components/studio/MergePanel";
import { Lightbox, type LightboxItem } from "@/components/studio/Lightbox";

export type StudioProps = {
  data: ProjectStatusDTO;
  refresh: () => Promise<void>;
  openLightbox: (item: LightboxItem) => void;
};

/** The single-screen Studio: settings column on the left, scenes and merge panel on the right. */
export function Studio({ initial, sceneSeconds }: { initial: ProjectStatusDTO; sceneSeconds: number }) {
  const [data, setData] = useState(initial);
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const mergeRef = useRef<HTMLDivElement>(null);
  const id = initial.project.id;

  const refresh = useCallback(async () => {
    setData(await api<ProjectStatusDTO>(`/api/projects/${id}`));
  }, [id]);

  const st = stepState(data);
  const working = st.running.some(Boolean);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => refresh().catch(() => {}), 2500);
    return () => clearInterval(t);
  }, [working, refresh]);

  const props: StudioProps = { data, refresh, openLightbox: setLightbox };
  const showMerge = st.done[2] || data.renders.length > 0;

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <ProjectTabs project={{ id, title: data.project.title }} counts={st.counts} />
      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <Sidebar
          {...props}
          st={st}
          sceneSeconds={sceneSeconds}
          onMerge={() => mergeRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
        />
        <main className="flex-1 px-4 pb-36 pt-4 lg:min-h-0 lg:overflow-y-auto lg:px-6 lg:pb-8">
          {data.mockMedia && (
            <p className="mb-4 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-accent">
              {data.mediaMode === "offline"
                ? "Chế độ offline: kịch bản, caption theo mẫu; ảnh và video cảnh làm từ ảnh bạn tải lên. Không gọi Google, không tốn phí."
                : "Chế độ thử: ảnh và video cảnh được làm từ ảnh bạn tải lên (không gọi Google, không tốn phí)."}
            </p>
          )}
          <SceneColumns {...props} />
          {showMerge && (
            <div ref={mergeRef} id="ghep-phim" className="mt-8 scroll-mt-4">
              <MergePanel {...props} />
            </div>
          )}
        </main>
      </div>
      {lightbox && <Lightbox item={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
