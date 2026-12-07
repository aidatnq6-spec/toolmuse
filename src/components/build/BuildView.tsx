"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AI_LABEL_NOTICE, Button, ErrorText, Notice, api } from "@/components/ui";
import { ContactSheet, seekVideo } from "@/components/review/ContactSheet";
import { ReviewBox } from "@/components/studio/MergePanel";
import { sourceHref } from "@/lib/project/sources";
import { BUILD_STATUS } from "@/lib/build/labels";
import type { BuildViewDTO } from "@/lib/build/status";

const POLL_MS = 3_000;

function elapsed(fromIso: string, toMs: number) {
  const s = Math.max(0, Math.floor((toMs - new Date(fromIso).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h} giờ ` : ""}${m} phút ${String(s % 60).padStart(2, "0")} giây`;
}

/** A project made by a template build: progress while the build machine works, then the video to review. */
export function BuildView({ initial }: { initial: BuildViewDTO }) {
  const [view, setView] = useState(initial);
  // Set after mount, so the server and the browser render the same first frame.
  const [now, setNow] = useState<number>();
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const { build, render, project } = view;
  const posting = !!render?.posts.some((p) => p.status === "queued" || p.status === "running");
  const active = build.status === "queued" || build.status === "running" || posting || !!render?.sheetPending;

  const refresh = useCallback(async () => {
    setView(await api<BuildViewDTO>(`/api/projects/${project.id}/build`));
  }, [project.id]);

  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const t = setInterval(() => {
      setNow(Date.now());
      refresh().catch(() => {});
    }, POLL_MS);
    return () => clearInterval(t);
  }, [active, refresh]);

  const cancel = async () => {
    setStopping(true);
    setError(undefined);
    try {
      await api(`/api/builds/${build.id}/cancel`, { method: "POST" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không dừng được");
    } finally {
      setStopping(false);
    }
  };

  const badge = BUILD_STATUS[build.status];
  const viaClaude = build.source === "mcp";
  return (
    <div className="mx-auto flex max-w-[920px] flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <p className="text-sm text-muted">
            <Link href="/du-an" className="hover:text-accent">
              Dự án
            </Link>{" "}
            › {build.templateName}
          </p>
          <h1 className="text-[22px] font-bold [overflow-wrap:anywhere]">{project.title}</h1>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge.cls}`}>{badge.label}</span>
      </header>

      {build.runnerLost && <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{viaClaude ? "Claude mất liên lạc" : "Máy dựng mất kết nối"}</p>}

      {build.status === "queued" && (
        <section className="panel p-5 text-sm">
          {view.runnerOnline ? "Máy dựng sẽ nhận việc trong ít giây…" : "Máy dựng đang tắt, việc sẽ chạy khi máy bật"}
          <div className="mt-3">
            <Button variant="secondary" busy={stopping} onClick={cancel}>
              Hủy việc dựng
            </Button>
          </div>
        </section>
      )}

      {build.status === "running" && (
        <section className="panel flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="mr-auto font-semibold">{build.step ?? (viaClaude ? "Đang chờ Claude báo…" : "Đang khởi động…")}</span>
            {build.startedAt && now && <span className="text-xs text-muted">Đã chạy {elapsed(build.startedAt, now)}</span>}
          </div>
          <pre className="max-h-80 overflow-auto rounded-xl bg-[#0f1424] p-3 text-[12px] leading-relaxed whitespace-pre-wrap text-[#d6dcf5]">
            {build.log.length ? build.log.join("\n") : "Chưa có nhật ký"}
          </pre>
          <div>
            <Button variant="secondary" busy={stopping} disabled={build.cancelRequested} onClick={cancel}>
              {build.cancelRequested ? "Đang dừng…" : "Dừng việc dựng"}
            </Button>
          </div>
        </section>
      )}

      {(build.status === "failed" || build.status === "cancelled") && (
        <section className="panel flex flex-col gap-2 p-5 text-sm">
          {build.error && <p className={build.status === "failed" ? "text-danger" : "text-muted"}>{build.error}</p>}
          {build.log.length > 0 && (
            <details>
              <summary className="cursor-pointer text-xs text-muted">Nhật ký</summary>
              <pre className="mt-2 max-h-60 overflow-auto rounded-xl bg-[#0f1424] p-3 text-[12px] whitespace-pre-wrap text-[#d6dcf5]">{build.log.join("\n")}</pre>
            </details>
          )}
          <Link href={sourceHref("template")} className="self-start font-semibold text-accent underline">
            Gửi lại
          </Link>
        </section>
      )}

      {build.status === "done" && render && (
        <section className="panel flex flex-col items-center gap-3 p-5">
          {render.videoUrl ? (
            <>
              <video ref={videoRef} src={render.videoUrl} controls playsInline className="max-h-[70vh] w-full rounded-xl bg-black object-contain" />
              {render.downloadUrl && (
                <a href={render.downloadUrl} className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-ok px-4 text-sm font-semibold text-white">
                  ↓ Tải video
                </a>
              )}
              <Notice className="self-start">{AI_LABEL_NOTICE}</Notice>
            </>
          ) : (
            render.expired && <p className="text-sm text-muted">Video đã quá 30 ngày và đã được xóa.</p>
          )}
          {!render.expired && render.sheetPending && <p className="self-start text-xs text-muted">Đang tạo bảng khung hình…</p>}
          {!render.expired && render.sheet && <ContactSheet sheet={render.sheet} onSeek={(t) => seekVideo(videoRef.current, t)} />}
          {!render.expired && <ReviewBox render={render} refresh={refresh} />}
        </section>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
