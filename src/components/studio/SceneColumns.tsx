"use client";
import { useEffect, useState } from "react";
import type { SceneDTO } from "@/lib/project/status";
import { Button, ErrorText, Spinner, StatusBadge, api, inputClass, jsonInit } from "@/components/ui";
import type { StudioProps } from "@/components/studio/Studio";

const busy = (s: string) => s === "queued" || s === "running";

/** Main area: empty state, or the global style box and the scene columns. */
export function SceneColumns(props: StudioProps) {
  const { data } = props;
  if (!data.scenes.length) {
    const scripting = data.project.status === "scripting";
    return (
      <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-3 text-center">
        <p className="text-2xl font-black tracking-tight text-accent/80">Muse</p>
        {scripting ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> Muse đang viết kịch bản…
          </p>
        ) : (
          <>
            <p className="text-sm font-bold uppercase tracking-wider text-accent">THÊM ẢNH, NHẬP Ý TƯỞNG RỒI BẤM “1. LẬP KỊCH BẢN”</p>
            <p className="max-w-md text-xs text-muted">
              Quy trình: 1. Lập kịch bản → 2. Tạo ảnh từng cảnh (khuyên nhân vật, sản phẩm) → 3. Tạo video từ ảnh → 4. Ghép phim
            </p>
            {data.scriptJob?.status === "failed" && <ErrorText>{data.scriptJob.error}</ErrorText>}
          </>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <GlobalStyle {...props} />
      <div className="flex gap-3 overflow-x-auto pb-3">
        {data.scenes.map((s) => (
          <SceneCard key={s.id} scene={s} {...props} />
        ))}
      </div>
    </div>
  );
}

function GlobalStyle({ data }: StudioProps) {
  const [text, setText] = useState(data.project.globalStyle);
  const [saved, setSaved] = useState(false);
  useEffect(() => setText(data.project.globalStyle), [data.project.globalStyle]);
  return (
    <section className="rounded-xl border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="section-title">Phong cách chung của video</h3>
        <span className="text-[11px] text-muted">{saved ? "Đã lưu" : "Gửi kèm mọi lần tạo ảnh và video"}</span>
      </div>
      <textarea
        className={`${inputClass} w-full`}
        rows={2}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
        onBlur={async () => {
          if (text === data.project.globalStyle) return;
          await api(`/api/projects/${data.project.id}/style`, jsonInit("PUT", { globalStyle: text })).catch(() => {});
          setSaved(true);
        }}
      />
    </section>
  );
}

function SceneCard({ scene, data, refresh, openLightbox }: StudioProps & { scene: SceneDTO }) {
  const [title, setTitle] = useState(scene.title);
  const [description, setDescription] = useState(scene.description);
  const [dialogue, setDialogue] = useState(scene.dialogue);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const portrait = (data.project.config.aspectRatio ?? "9:16") === "9:16";
  const label = `Cảnh ${scene.index + 1}${scene.title ? `: ${scene.title}` : ""}`;

  useEffect(() => {
    setTitle(scene.title);
    setDescription(scene.description);
    setDialogue(scene.dialogue);
  }, [scene.id, scene.title, scene.description, scene.dialogue]);

  async function run(key: string, fn: () => Promise<unknown>) {
    setPending(key);
    setError(undefined);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  const saveText = () => {
    if (title === scene.title && description === scene.description && dialogue === scene.dialogue) return;
    run("text", () =>
      api(`/api/projects/${data.project.id}/script`, jsonInit("PUT", { scenes: [{ id: scene.id, title, description, camera: scene.camera, action: scene.action, dialogue }] })),
    );
  };
  const patch = (body: Record<string, unknown>) => run("flag", () => api(`/api/scenes/${scene.id}`, jsonInit("PATCH", body)));
  const upload = (kind: "image" | "video", file: File) =>
    run(`up-${kind}`, () => {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", file);
      return api(`/api/scenes/${scene.id}/upload`, { method: "POST", body: form });
    });

  const media = (kind: "image" | "video") => {
    const url = kind === "image" ? scene.imageUrl : scene.videoUrl;
    const status = kind === "image" ? scene.imageStatus : scene.videoStatus;
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase text-muted">
          <span>{kind === "image" ? "Ảnh" : "Video"}</span>
          <StatusBadge status={status} />
        </div>
        <button
          type="button"
          disabled={!url}
          onClick={() => url && openLightbox({ title: label, src: url, kind })}
          className={`${portrait ? "aspect-[9/16]" : "aspect-video"} flex items-center justify-center overflow-hidden rounded-lg border border-border bg-card-2`}
        >
          {url && kind === "image" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={label} className="size-full object-cover" />
          )}
          {url && kind === "video" && <video src={url} muted playsInline preload="metadata" poster={scene.imageUrl} className="size-full object-cover" />}
          {!url && (busy(status) ? <Spinner /> : <span className="text-2xl text-muted/40">{kind === "image" ? "🖼" : "🎬"}</span>)}
        </button>
      </div>
    );
  };

  const iconBtn = "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-sm text-muted hover:border-accent hover:text-accent";

  return (
    <article className="flex w-[260px] shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-fg">{scene.index + 1}</span>
        <input className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none" value={title} placeholder="Tiêu đề cảnh" onChange={(e) => setTitle(e.target.value)} onBlur={saveText} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {media("image")}
        {media("video")}
      </div>
      <textarea className={`${inputClass} text-xs`} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} onBlur={saveText} aria-label="Mô tả cảnh" />
      <textarea className={`${inputClass} text-xs`} rows={3} value={dialogue} placeholder="Lời thoại" onChange={(e) => setDialogue(e.target.value)} onBlur={saveText} aria-label="Lời thoại" />
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={scene.hasProduct} onChange={(e) => patch({ hasProduct: e.target.checked })} className="accent-yellow-400" />
          Có sản phẩm
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={scene.muteOnMerge} onChange={(e) => patch({ muteOnMerge: e.target.checked })} className="accent-yellow-400" />
          Tắt tiếng khi ghép
        </label>
      </div>
      <div className="flex items-center gap-1.5">
        <Button
          variant="secondary"
          className="flex-1 !px-2"
          busy={pending === "img"}
          disabled={busy(scene.imageStatus)}
          onClick={() => run("img", () => api(`/api/scenes/${scene.id}/image`, { method: "POST" }))}
        >
          🖼 {scene.imageStatus === "idle" ? "Tạo ảnh" : "Tạo lại ảnh"}
        </Button>
        <label className={iconBtn} title="Tải ảnh của bạn lên cảnh này">
          {pending === "up-image" ? <Spinner /> : "↑"}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload("image", e.target.files[0])} />
        </label>
        {scene.imageUrl && (
          <a href={scene.imageUrl} download className={iconBtn} title="Tải ảnh về">
            ↓
          </a>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <Button
          variant="ok"
          className="flex-1 !px-2"
          busy={pending === "vid"}
          disabled={scene.imageStatus !== "done" || busy(scene.videoStatus)}
          onClick={() => run("vid", () => api(`/api/scenes/${scene.id}/video`, { method: "POST" }))}
        >
          🎬 {scene.videoStatus === "idle" ? "Tạo video" : "Tạo lại video"}
        </Button>
        <label className={iconBtn} title="Tải video của bạn lên cảnh này">
          {pending === "up-video" ? <Spinner /> : "↑"}
          <input type="file" accept="video/mp4,video/quicktime" className="hidden" onChange={(e) => e.target.files?.[0] && upload("video", e.target.files[0])} />
        </label>
        {scene.videoUrl && (
          <a href={scene.videoUrl} download className={iconBtn} title="Tải video về">
            ↓
          </a>
        )}
      </div>
      <ErrorText>{error ?? scene.error}</ErrorText>
    </article>
  );
}
