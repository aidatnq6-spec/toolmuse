"use client";
import { useEffect, useState } from "react";
import type { SceneDTO } from "@/lib/project/status";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Spinner, StatusBadge, api, inputClass, jsonInit } from "@/components/ui";
import type { StudioProps } from "@/components/studio/Studio";
import { joinFlowPrompts, planBulkUpload } from "@/lib/project/flow";
import { countSyllables } from "@/lib/project/speech";

const FLOW_URL = "https://labs.google/fx/tools/flow";

const busy = (s: string) => s === "queued" || s === "running";

/** Main area: empty state, or the global style box and the scene columns. */
export function SceneColumns(props: StudioProps) {
  const { data } = props;
  if (!data.scenes.length) {
    const scripting = data.project.status === "scripting";
    return (
      <div className="panel flex min-h-[50dvh] flex-col p-5 items-center justify-center gap-3 text-center">
        <Icon name="film" className="size-10 text-muted" />
        {scripting ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> Muse đang viết kịch bản…
          </p>
        ) : (
          <>
            <p className="text-base font-bold">Thêm ảnh, nhập ý tưởng rồi bấm “Lập kịch bản”</p>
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
      <FlowBar {...props} />
      <section className="panel p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
          <Icon name="film" className="size-[18px]" />
          Các cảnh · {data.scenes.length}
        </h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3.5">
          {data.scenes.map((s) => (
            <SceneCard key={s.id} scene={s} {...props} />
          ))}
        </div>
      </section>
    </div>
  );
}

/** Manual Google Flow workflow: copy every prompt at once, open Flow, then drop all downloaded images or clips. */
function FlowBar({ data, refresh }: StudioProps) {
  const [status, setStatus] = useState<string>();
  async function uploadAll(files: File[], kind: "image" | "video") {
    const what = kind === "image" ? "ảnh" : "clip";
    const { pairs, skipped } = planBulkUpload(files, data.scenes);
    let ok = 0;
    let failed: string | undefined;
    for (const [i, { file, sceneId }] of pairs.entries()) {
      setStatus(`Đang tải ${what} ${i + 1}/${pairs.length}: ${file.name}…`);
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", file);
      try {
        await api(`/api/scenes/${sceneId}/upload`, { method: "POST", body: form });
        ok++;
      } catch (e) {
        failed = `${file.name}: ${(e as Error).message}`;
      }
    }
    await refresh();
    setStatus(
      `Đã tải ${ok}/${pairs.length} ${what} vào các cảnh theo thứ tự tên file${skipped ? `, bỏ qua ${skipped} ${what} thừa` : ""}.${failed ? ` Lỗi ${failed}` : ""}`,
    );
  }
  async function copyAll(kind: "image" | "video") {
    const text = joinFlowPrompts(data.scenes.map((s) => (kind === "image" ? s.flowImagePrompt : s.flowPrompt)));
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setStatus(`Đã chép prompt ${kind === "image" ? "ảnh" : "video"} của ${data.scenes.length} cảnh.`);
  }
  const chip = "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card-2 px-3 font-semibold hover:border-accent";
  return (
    <section className="panel flex flex-wrap items-center gap-2 p-5 text-xs">
      <span className="text-sm font-bold">Làm ảnh và clip bằng Google Flow (gói AI Pro)</span>
      <span className="w-full text-muted">Chép prompt → dán vào Flow → tải ảnh/clip về → kéo thả tất cả vào đây (xếp theo thứ tự tên file).</span>
      <button type="button" className={chip} onClick={() => copyAll("image")}>
        <Icon name="copy" />
        Chép tất cả prompt ảnh
      </button>
      <button type="button" className={chip} onClick={() => copyAll("video")}>
        <Icon name="copy" />
        Chép tất cả prompt video
      </button>
      <a href={FLOW_URL} target="_blank" rel="noreferrer" className={chip}>
        Mở Google Flow
      </a>
      <label className={chip}>
        <Icon name="up" />
        Tải nhiều ảnh từ Flow
        <input type="file" multiple accept="image/*" className="hidden" onChange={(e) => e.target.files?.length && uploadAll([...e.target.files], "image")} />
      </label>
      <label className={chip}>
        <Icon name="up" />
        Tải nhiều clip từ Flow
        <input type="file" multiple accept="video/mp4,video/quicktime" className="hidden" onChange={(e) => e.target.files?.length && uploadAll([...e.target.files], "video")} />
      </label>
      {status && <span className="w-full text-muted">{status}</span>}
    </section>
  );
}

function GlobalStyle({ data }: StudioProps) {
  const [text, setText] = useState(data.project.globalStyle);
  const [saved, setSaved] = useState(false);
  useEffect(() => setText(data.project.globalStyle), [data.project.globalStyle]);
  return (
    <section className="panel p-5">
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
  const [copied, setCopied] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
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
    const via = kind === "image" ? scene.imageVia : scene.videoVia;
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-xs text-muted">
          <span>{kind === "image" ? "Ảnh" : "Video"}</span>
          <StatusBadge status={status} />
        </div>
        <button
          type="button"
          disabled={!url}
          onClick={() => url && openLightbox({ title: label, src: url, kind })}
          className={`${portrait ? "h-48" : "aspect-video"} flex items-center justify-center overflow-hidden rounded-lg bg-card-2`}
        >
          {url && kind === "image" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={label} className="size-full object-contain" />
          )}
          {url && kind === "video" && <video src={url} muted playsInline preload="metadata" poster={scene.imageUrl} className="size-full object-contain" />}
          {!url && (busy(status) ? <Spinner /> : <Icon name={kind === "image" ? "image" : "play"} className="size-6 text-muted" />)}
        </button>
        {via === "openrouter" && <span className="text-[11px] text-muted">Tạo bằng OpenRouter</span>}
      </div>
    );
  };

  const iconBtn = "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-sm text-muted hover:border-accent hover:text-accent";

  return (
    <article className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-border p-3.5">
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
      {data.speechBudget !== null && dialogue.trim() && <SyllableMeter text={dialogue} budget={data.speechBudget} />}
      <div className="grid grid-cols-2 gap-2 empty:hidden">
      {scene.flowImagePrompt && (
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(scene.flowImagePrompt!);
            setCopiedImage(true);
            setTimeout(() => setCopiedImage(false), 1500);
          }}
          className="min-h-9 rounded-lg border border-border bg-card-2 px-2 text-xs font-semibold hover:border-accent"
          title="Chép câu lệnh tạo ảnh để dán vào Google Flow"
        >
          {copiedImage ? "Đã chép" : "Prompt ảnh Flow"}
        </button>
      )}
      {scene.flowPrompt && (
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(scene.flowPrompt!);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="min-h-9 rounded-lg border border-border bg-card-2 px-2 text-xs font-semibold hover:border-accent"
          title="Chép câu lệnh để dán vào Google Flow"
        >
          {copied ? "Đã chép" : "Prompt video Flow"}
        </button>
      )}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {/* Without a product the flag changes no prompt, but toggling it would still reset the scene's media. */}
        {data.project.hasProduct && (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={scene.hasProduct} onChange={(e) => patch({ hasProduct: e.target.checked })} className="accent-accent" />
            Có sản phẩm
          </label>
        )}
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={scene.muteOnMerge} onChange={(e) => patch({ muteOnMerge: e.target.checked })} className="accent-accent" />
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
          {scene.imageStatus === "idle" ? "Tạo ảnh" : "Tạo lại ảnh"}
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
          variant={scene.videoStatus === "done" ? "secondary" : "primary"}
          className="flex-1 !px-2"
          busy={pending === "vid"}
          disabled={scene.imageStatus !== "done" || busy(scene.videoStatus)}
          onClick={() => run("vid", () => api(`/api/scenes/${scene.id}/video`, { method: "POST" }))}
        >
          {scene.videoStatus === "idle" ? "Tạo video" : "Tạo lại video"}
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

/** "18/24 âm tiết" under a line; red with a hint once the line is too long for the clip. */
function SyllableMeter({ text, budget }: { text: string; budget: number }) {
  const n = countSyllables(text);
  const over = n > budget;
  return (
    <p className={`-mt-1 text-[11px] ${over ? "font-semibold text-danger" : "text-muted"}`} title="Lời dài quá thời lượng cảnh sẽ bị nuốt chữ ở cuối">
      {n}/{budget} âm tiết{over ? ` · dài quá, dễ bị nuốt chữ — bớt ${n - budget} chữ` : ""}
    </p>
  );
}
