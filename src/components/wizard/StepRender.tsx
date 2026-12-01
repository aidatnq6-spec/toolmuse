"use client";
import { useState } from "react";
import { Button, Card, ErrorText, Field, Spinner, StatusBadge, api, inputClass, jsonInit } from "@/components/ui";
import type { StepProps } from "@/components/wizard/Wizard";

export function StepRender({ data, refresh }: StepProps) {
  const music = data.assets.find((a) => a.kind === "music");
  const [s, setS] = useState({ subtitles: true, fontSize: "vua", position: "duoi", musicVolume: 0.15, speed: 1, useMusic: true });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const latest = data.renders[0];
  const working = latest && (latest.status === "queued" || latest.status === "running");
  const allVideos = data.scenes.length > 0 && data.scenes.every((x) => x.videoStatus === "done");

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const uploadMusic = (file: File) =>
    run("music", () => {
      const form = new FormData();
      form.set("kind", "music");
      form.set("file", file);
      return api(`/api/projects/${data.project.id}/assets`, { method: "POST", body: form });
    });

  const merge = () =>
    run("merge", () =>
      api(
        `/api/projects/${data.project.id}/render`,
        jsonInit("POST", {
          subtitles: s.subtitles,
          fontSize: s.fontSize,
          position: s.position,
          musicVolume: s.musicVolume,
          speed: s.speed,
          musicAssetId: s.useMusic && music ? music.id : undefined,
        }),
      ),
    );

  const captionText = latest ? [latest.caption, latest.hashtags.join(" ")].filter(Boolean).join("\n\n") : "";

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="flex flex-col gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.subtitles} onChange={(e) => setS({ ...s, subtitles: e.target.checked })} />
          Chạy phụ đề theo lời thoại
        </label>
        {s.subtitles && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cỡ chữ">
              <select className={inputClass} value={s.fontSize} onChange={(e) => setS({ ...s, fontSize: e.target.value })}>
                <option value="nho">Nhỏ</option>
                <option value="vua">Vừa</option>
                <option value="lon">Lớn</option>
              </select>
            </Field>
            <Field label="Vị trí">
              <select className={inputClass} value={s.position} onChange={(e) => setS({ ...s, position: e.target.value })}>
                <option value="duoi">Phía dưới</option>
                <option value="giua">Giữa màn hình</option>
              </select>
            </Field>
          </div>
        )}
        <Field label="Tốc độ video">
          <select className={inputClass} value={s.speed} onChange={(e) => setS({ ...s, speed: Number(e.target.value) })}>
            <option value={1}>Bình thường</option>
            <option value={1.1}>Nhanh 1.1×</option>
            <option value={1.25}>Nhanh 1.25×</option>
          </select>
        </Field>
        <Field label="Nhạc nền" hint="MP3, M4A hoặc WAV tối đa 15 MB. Dùng nhạc bạn có quyền sử dụng.">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {music ? <span>Đã có nhạc nền</span> : <span className="text-muted">Chưa có</span>}
            <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5">
              {busy === "music" ? <Spinner /> : music ? "Đổi nhạc" : "Tải nhạc lên"}
              <input type="file" accept="audio/mpeg,audio/mp4,audio/wav,.mp3,.m4a,.wav" className="hidden" onChange={(e) => e.target.files?.[0] && uploadMusic(e.target.files[0])} />
            </label>
            {music && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={s.useMusic} onChange={(e) => setS({ ...s, useMusic: e.target.checked })} />
                Dùng
              </label>
            )}
          </div>
        </Field>
        {music && s.useMusic && (
          <Field label={`Âm lượng nhạc: ${Math.round(s.musicVolume * 100)}%`}>
            <input type="range" min={0} max={1} step={0.05} value={s.musicVolume} onChange={(e) => setS({ ...s, musicVolume: Number(e.target.value) })} />
          </Field>
        )}
        <ErrorText>{error}</ErrorText>
        <Button busy={busy === "merge"} disabled={!allVideos || !!working} onClick={merge}>
          Ghép phim
        </Button>
        {!allVideos && <p className="text-xs text-muted">Cần có video cho tất cả cảnh trước khi ghép.</p>}
      </Card>

      <Card className="flex flex-col gap-3">
        {!latest ? (
          <p className="text-sm text-muted">Video ghép sẽ hiện ở đây.</p>
        ) : (
          <>
            <div className="flex items-center gap-2 text-sm">
              Kết quả <StatusBadge status={latest.status} />
            </div>
            <ErrorText>{latest.error}</ErrorText>
            {latest.expired && <p className="text-sm text-muted">Video đã quá 30 ngày và đã được xóa. Hãy tạo lại ảnh, video và ghép lại.</p>}
            {latest.videoUrl && <video src={latest.videoUrl} controls playsInline className="mx-auto max-h-[70vh] rounded-lg" />}
            {latest.status === "done" && (
              <>
                <textarea readOnly className={inputClass} rows={5} value={captionText || "Chưa có caption"} />
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    disabled={!captionText}
                    onClick={async () => {
                      await navigator.clipboard.writeText(captionText);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                  >
                    {copied ? "Đã sao chép" : "Sao chép caption"}
                  </Button>
                  <Button variant="secondary" busy={busy === "caption"} onClick={() => run("caption", () => api(`/api/renders/${latest.id}/caption`, { method: "POST" }))}>
                    Tạo lại caption
                  </Button>
                  {latest.downloadUrl && (
                    <a href={latest.downloadUrl} className="inline-flex min-h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">
                      Tải video
                    </a>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
