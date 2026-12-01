"use client";
import { useState } from "react";
import { Button, Card, ErrorText, StatusBadge, api } from "@/components/ui";
import type { StepProps } from "@/components/wizard/Wizard";

const busy = (s: string) => s === "queued" || s === "running";

export function StepScenes({ data, refresh, next }: StepProps) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState<string | null>(null);

  async function call(key: string, path: string) {
    setPending(key);
    setError(undefined);
    try {
      await api(path, { method: "POST" });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  const id = data.project.id;
  const scenes = data.scenes;
  const imagesToMake = scenes.some((s) => s.imageStatus === "idle" || s.imageStatus === "failed");
  const videosReady = scenes.some((s) => s.imageStatus === "done" && (s.videoStatus === "idle" || s.videoStatus === "failed"));
  const allVideos = scenes.length > 0 && scenes.every((s) => s.videoStatus === "done");

  if (!scenes.length) return <Card><p className="text-sm text-muted">Hãy lập kịch bản trước.</p></Card>;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm text-muted">
          Tạo ảnh, kiểm tra từng ảnh (chưa đúng thì Tạo lại), rồi tạo video. Video tính phí theo giây trên tài khoản Google của bạn.
        </p>
        <Button variant="secondary" busy={pending === "images"} disabled={!imagesToMake} onClick={() => call("images", `/api/projects/${id}/scenes/images`)}>
          Tạo ảnh tất cả cảnh
        </Button>
        <Button busy={pending === "videos"} disabled={!videosReady} onClick={() => call("videos", `/api/projects/${id}/scenes/videos`)}>
          Tạo video tất cả cảnh
        </Button>
      </Card>
      {data.mockMedia && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Chế độ thử: ảnh và video cảnh được làm từ ảnh bạn tải lên (không gọi Google, không tốn phí). Bật thanh toán Google rồi đặt MEDIA_MODE=google để dùng AI thật.
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {scenes.map((s) => (
          <Card key={s.id} className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="font-medium">Cảnh {s.index + 1}</p>
            </div>
            <div className="aspect-[9/16] overflow-hidden rounded-lg bg-background">
              {s.videoUrl ? (
                <video src={s.videoUrl} controls playsInline className="size-full object-cover" poster={s.imageUrl} />
              ) : s.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.imageUrl} alt={`Cảnh ${s.index + 1}`} className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center p-4 text-center text-xs text-muted">{s.description}</div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Ảnh</span>
              <StatusBadge status={s.imageStatus} />
              <Button variant="ghost" className="ml-auto" disabled={busy(s.imageStatus)} busy={pending === `img-${s.id}`} onClick={() => call(`img-${s.id}`, `/api/scenes/${s.id}/image`)}>
                {s.imageStatus === "idle" ? "Tạo ảnh" : "Tạo lại"}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Video</span>
              <StatusBadge status={s.videoStatus} />
              <Button
                variant="ghost"
                className="ml-auto"
                disabled={s.imageStatus !== "done" || busy(s.videoStatus)}
                busy={pending === `vid-${s.id}`}
                onClick={() => call(`vid-${s.id}`, `/api/scenes/${s.id}/video`)}
              >
                {s.videoStatus === "idle" ? "Tạo video" : "Tạo lại"}
              </Button>
            </div>
            <ErrorText>{s.error}</ErrorText>
          </Card>
        ))}
      </div>
      <Button className="self-end" disabled={!allVideos} onClick={next}>
        Sang bước ghép phim
      </Button>
    </div>
  );
}
