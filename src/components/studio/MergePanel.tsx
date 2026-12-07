"use client";
import { useEffect, useRef, useState } from "react";
import { AI_LABEL_NOTICE, Button, ErrorText, Notice, Segmented, Spinner, StatusBadge, api, inputClass, jsonInit } from "@/components/ui";
import { ContactSheet, seekVideo } from "@/components/review/ContactSheet";
import type { StudioProps } from "@/components/studio/Studio";
import type { RenderDTO } from "@/lib/project/status";
import { PLATFORM_LABEL } from "@/lib/publish/platforms";

type Settings = {
  trimSilence: boolean;
  subtitles: boolean;
  fontSize: "nho" | "vua" | "lon";
  position: "tren" | "giua" | "duoi";
  subtitleStyle: "tiktok" | "co_dien" | "nen_den";
  ctaEnd: boolean;
  ctaText: string;
  useLogo: boolean;
  speed: 1 | 1.15 | 1.25;
  useMusic: boolean;
  musicVolume: number;
  keytext: boolean;
  sfx: boolean;
  transition: "cat" | "hoa_mo" | "luot" | "chop";
};

const OFF_ON = [[false, "Tắt"], [true, "Bật"]] as const;

/** "4. GHÉP PHIM": options, the merge button with progress, preview, download and caption. */
export function MergePanel({ data, refresh }: StudioProps) {
  const id = data.project.id;
  const music = data.assets.find((a) => a.kind === "music");
  const logo = data.assets.find((a) => a.kind === "logo");
  // With no logo of its own the project can still show its brand kit's.
  const kitLogo = !logo && data.brandKit?.hasLogo ? data.brandKit : null;
  const hasLogo = !!logo || !!kitLogo;
  // The end card shows the first product photo, so it needs one.
  const hasProductPhoto = data.assets.some((a) => a.kind === "product");
  const latest = data.renders[0];
  const videoRef = useRef<HTMLVideoElement>(null);
  const working = latest && (latest.status === "queued" || latest.status === "running");
  const allVideos = data.scenes.length > 0 && data.scenes.every((s) => s.videoStatus === "done");
  const seconds = data.costEstimate?.seconds;
  const [s, setS] = useState<Settings>({
    trimSilence: false,
    subtitles: true,
    fontSize: "vua",
    position: "duoi",
    subtitleStyle: "tiktok",
    ctaEnd: false,
    ctaText: "Bấm giỏ hàng mua ngay",
    useLogo: true,
    speed: 1,
    useMusic: true,
    musicVolume: 0.15,
    keytext: true,
    sfx: true,
    transition: "cat",
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));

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

  const uploadAsset = (kind: "music" | "logo", file: File) =>
    run(kind, () => {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", file);
      return api(`/api/projects/${id}/assets`, { method: "POST", body: form });
    });

  const merge = () =>
    run("merge", () =>
      api(
        `/api/projects/${id}/render`,
        jsonInit("POST", {
          trimSilence: s.trimSilence,
          subtitles: s.subtitles,
          fontSize: s.fontSize,
          position: s.position,
          subtitleStyle: s.subtitleStyle,
          ctaEnd: s.ctaEnd && hasProductPhoto,
          ctaText: s.ctaText,
          speed: s.speed,
          keytext: s.keytext,
          sfx: s.sfx,
          transition: s.transition,
          musicVolume: s.musicVolume,
          musicAssetId: s.useMusic && music ? music.id : undefined,
          logoAssetId: s.useLogo && logo ? logo.id : undefined,
          useBrandLogo: s.useLogo,
        }),
      ),
    );

  const captionText = latest ? [latest.caption, latest.hashtags.join(" ")].filter(Boolean).join("\n\n") : "";
  const row = "grid grid-cols-[1fr_minmax(0,1.4fr)] items-center gap-3";
  const lbl = "text-[13px] text-muted";

  return (
    <div className="flex flex-col gap-6">
      <section className="grid gap-4 panel p-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(240px,1fr)]">
        <div className="flex flex-col gap-3">
          <h3 className="section-title">Ghép phim</h3>
          <p className="text-xs text-muted">
            Đủ {data.scenes.filter((x) => x.videoStatus === "done").length}/{data.scenes.length} cảnh.
            {seconds ? ` Video thành phẩm dài khoảng ${seconds} giây${s.ctaEnd && hasProductPhoto ? " (+2,5 giây cảnh kết)" : ""}.` : ""}
          </p>
          <div className={row}>
            <span className={lbl}>Tự cắt khoảng lặng đầu/cuối mỗi cảnh</span>
            <Segmented value={s.trimSilence} options={OFF_ON} onChange={(v) => set("trimSilence", v)} />
          </div>
          <div className={row}>
            <span className={lbl}>Phụ đề chạy theo lời thoại</span>
            <Segmented value={s.subtitles} options={OFF_ON} onChange={(v) => set("subtitles", v)} />
          </div>
          {s.subtitles && (
            <>
              <div className={row}>
                <span className={lbl}>Cỡ chữ</span>
                <Segmented value={s.fontSize} options={[["nho", "Nhỏ"], ["vua", "Vừa"], ["lon", "Lớn"]]} onChange={(v) => set("fontSize", v)} />
              </div>
              <div className={row}>
                <span className={lbl}>Vị trí</span>
                <Segmented value={s.position} options={[["tren", "Trên"], ["giua", "Giữa"], ["duoi", "Dưới"]]} onChange={(v) => set("position", v)} />
              </div>
              <div className={row}>
                <span className={lbl}>Kiểu phụ đề</span>
                <Segmented value={s.subtitleStyle} options={[["tiktok", "TikTok"], ["co_dien", "Cổ điển"], ["nen_den", "Nền đen"]]} onChange={(v) => set("subtitleStyle", v)} />
              </div>
            </>
          )}
          <div className={row}>
            <span className={lbl}>Từ khóa nhấn</span>
            <Segmented value={s.keytext} options={OFF_ON} onChange={(v) => set("keytext", v)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={s.ctaEnd && hasProductPhoto}
              disabled={!hasProductPhoto}
              onChange={(e) => set("ctaEnd", e.target.checked)}
              className="accent-accent"
            />
            Cảnh kết kêu gọi mua (+2,5 giây)
            {!hasProductPhoto && <span className="text-xs text-muted">· Cần ảnh sản phẩm</span>}
          </label>
          {s.ctaEnd && hasProductPhoto && <input className={inputClass} value={s.ctaText} maxLength={60} onChange={(e) => set("ctaText", e.target.value)} />}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={s.useLogo && hasLogo} disabled={!hasLogo} onChange={(e) => set("useLogo", e.target.checked)} className="accent-accent" />
              {kitLogo ? `Logo của thương hiệu ${kitLogo.name}` : "Logo shop ở góc video"}
            </label>
            <label className="cursor-pointer rounded-lg border border-border px-2 py-1 text-xs text-muted hover:border-accent hover:text-accent">
              {busy === "logo" ? <Spinner /> : logo ? "Đổi logo (PNG)" : "Tải logo (PNG nền trong)"}
              <input type="file" accept="image/png" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAsset("logo", e.target.files[0])} />
            </label>
            {logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo.url} alt="Logo" className="h-7 rounded bg-accent p-0.5" />
            )}
          </div>
          <div className={row}>
            <span className={lbl}>Tốc độ</span>
            <Segmented value={s.speed} options={[[1, "1x"], [1.15, "1.15x"], [1.25, "1.25x"]]} onChange={(v) => set("speed", v)} />
          </div>
          <div className={row}>
            <span className={lbl}>Chuyển cảnh</span>
            <Segmented
              value={s.transition}
              options={[["cat", "Cắt thẳng"], ["hoa_mo", "Hòa mờ"], ["luot", "Lướt ngang"], ["chop", "Chớp trắng"]]}
              onChange={(v) => set("transition", v)}
            />
          </div>
          <div className={row}>
            <span className={lbl}>Hiệu ứng âm thanh</span>
            <div className="flex flex-col gap-1">
              <Segmented value={s.sfx} options={OFF_ON} onChange={(v) => set("sfx", v)} />
              <span className="text-[11px] text-muted">Tiếng vút khi chuyển cảnh, tiếng bụp khi hiện từ khóa</span>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <span className={lbl}>Nhạc nền</span>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="cursor-pointer rounded-lg border border-border bg-card-2 px-3 py-1.5 text-xs hover:border-accent">
                {busy === "music" ? <Spinner /> : music ? "Đổi nhạc (mp3, m4a, wav)" : "Chọn file nhạc (mp3, m4a, wav)…"}
                <input type="file" accept="audio/mpeg,audio/mp4,audio/wav,.mp3,.m4a,.wav" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAsset("music", e.target.files[0])} />
              </label>
              {music && (
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={s.useMusic} onChange={(e) => set("useMusic", e.target.checked)} className="accent-accent" />
                  Dùng · âm lượng {Math.round(s.musicVolume * 100)}%
                </label>
              )}
            </div>
            {music && s.useMusic && <input type="range" min={0} max={1} step={0.05} value={s.musicVolume} onChange={(e) => set("musicVolume", Number(e.target.value))} className="accent-accent" />}
          </div>
          <ErrorText>{error ?? (latest?.status === "failed" ? latest.error : undefined)}</ErrorText>
          {working ? (
            <div className="flex flex-col gap-1.5">
              <div className="h-3 overflow-hidden rounded-full bg-card-2">
                <div className="h-full bg-accent transition-all" style={{ width: `${latest.progress}%` }} />
              </div>
              <p className="text-xs font-semibold text-accent">{latest.progressText ?? "Đang chờ…"}</p>
            </div>
          ) : (
            <Button className="w-full py-3 font-bold" busy={busy === "merge"} disabled={!allVideos} onClick={merge}>
              {latest?.status === "done" ? "Ghép lại" : "Ghép thành video hoàn chỉnh"}
            </Button>
          )}
          {!allVideos && <p className="text-xs text-muted">Cần có video cho tất cả cảnh trước khi ghép.</p>}
        </div>

        <div className="flex flex-col items-center gap-3">
          {latest?.videoUrl ? (
            <>
              <video ref={videoRef} src={latest.videoUrl} controls playsInline className="max-h-[60vh] w-full rounded-xl bg-black object-contain" />
              {latest.downloadUrl && (
                <a href={latest.downloadUrl} className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-ok px-4 text-sm font-semibold text-white">
                  ↓ Tải video
                </a>
              )}
              <Notice className="self-start">{AI_LABEL_NOTICE}</Notice>
            </>
          ) : (
            <div className="flex min-h-48 w-full items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted">
              {latest ? <StatusBadge status={latest.status} /> : "Video hoàn chỉnh hiện ở đây"}
            </div>
          )}
          {latest?.expired && <p className="text-xs text-muted">Video đã quá 30 ngày và đã được xóa. Hãy ghép lại.</p>}
          {latest?.status === "done" && !latest.expired && latest.sheetPending && <p className="self-start text-xs text-muted">Đang tạo bảng khung hình…</p>}
          {latest?.status === "done" && !latest.expired && latest.sheet && <ContactSheet sheet={latest.sheet} onSeek={(t) => seekVideo(videoRef.current, t)} />}
          {latest?.status === "done" && !latest.expired && <ReviewBox render={latest} refresh={refresh} />}
        </div>
      </section>

      <section className="panel p-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="section-title">Caption + Hashtag</h3>
          <button
            disabled={latest?.status !== "done" || busy === "caption"}
            onClick={() => run("caption", () => api(`/api/renders/${latest!.id}/caption`, { method: "POST" }))}
            className="rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-accent-fg disabled:opacity-40"
          >
            {busy === "caption" ? "Đang viết…" : "Viết caption + hashtag"}
          </button>
        </div>
        <p className="mb-2 text-xs text-muted">Mẫu viết caption cho TikTok / Reels / Shopee Video, có hashtag đúng năm.</p>
        <textarea readOnly className={`${inputClass} w-full`} rows={4} value={captionText} placeholder="Caption và hashtag hiện ở đây sau khi ghép phim" />
        <div className="mt-2 flex flex-wrap items-center gap-2">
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
          {latest?.status === "done" && latest.downloadUrl && (
            <span className="text-xs text-muted">
              Đã lưu trong <a href="/ket-qua" className="text-accent underline">Kết quả</a> (giữ 30 ngày).
            </span>
          )}
        </div>
      </section>
    </div>
  );
}

const REVIEW = {
  pending: { label: "Chờ duyệt", cls: "bg-warn-soft text-warn" },
  approved: { label: "Đã duyệt", cls: "bg-ok-soft text-ok" },
  changes_requested: { label: "Cần sửa", cls: "bg-danger-soft text-danger" },
} as const;

/** Sign-off before posting: approve, or send the video back with a note on what to fix. */
export function ReviewBox({ render, refresh }: { render: RenderDTO; refresh: () => Promise<void> }) {
  const { status, note, reviewedAt } = render.review;
  const [text, setText] = useState(note ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => setText(note ?? ""), [render.id, note]);

  async function review(next: RenderDTO["review"]["status"]) {
    setBusy(next);
    setError(undefined);
    try {
      await api(`/api/renders/${render.id}/review`, jsonInit("PUT", { status: next, note: next === "pending" ? undefined : text }));
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const when = reviewedAt ? new Date(reviewedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : null;
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl border border-border bg-card-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-muted">Duyệt trước khi đăng</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${REVIEW[status].cls}`}>{REVIEW[status].label}</span>
      </div>
      {status === "pending" ? (
        <>
          <textarea
            className={`${inputClass} text-xs`}
            rows={2}
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ghi chú (bắt buộc khi yêu cầu sửa), ví dụ: cảnh 3 bị nuốt chữ, logo che mặt…"
          />
          <div className="flex gap-2">
            <Button variant="ok" className="flex-1" busy={busy === "approved"} disabled={!!busy} onClick={() => review("approved")}>
              {render.publishTargets.length ? "✓ Duyệt & đăng" : "✓ Duyệt"}
            </Button>
            <Button variant="secondary" className="flex-1" busy={busy === "changes_requested"} disabled={!!busy || !text.trim()} onClick={() => review("changes_requested")}>
              Yêu cầu sửa
            </Button>
          </div>
          {render.publishTargets.length > 0 && (
            <p className="text-[11px] text-muted">Sẽ đăng lên: {render.publishTargets.map((p) => PLATFORM_LABEL[p]).join(", ")}</p>
          )}
        </>
      ) : (
        <>
          {note && <p className="whitespace-pre-wrap text-xs">{note}</p>}
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
            <span>{when}</span>
            <button className="underline hover:text-accent disabled:opacity-40" disabled={!!busy} onClick={() => review("pending")}>
              Duyệt lại
            </button>
          </div>
        </>
      )}
      {render.posts.length > 0 && <PostList posts={render.posts} canRetry={status === "approved"} refresh={refresh} />}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** One line per channel: posting, posted (with a link), or failed with "Thử lại". */
function PostList({ posts, canRetry, refresh }: { posts: RenderDTO["posts"]; canRetry: boolean; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  async function retry(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      await api(`/api/posts/${id}/retry`, { method: "POST" });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <ul className="flex flex-col gap-1 border-t border-border pt-2 text-xs">
      {posts.map((p) => (
        <li key={p.id} className="flex items-start justify-between gap-2">
          <span className="font-medium">{PLATFORM_LABEL[p.platform]}</span>
          {p.status === "done" ? (
            <span className="text-right text-ok">
              {p.visibility === "private" ? "Đã đăng (riêng tư) — vào kênh chuyển công khai" : "Đã đăng"}
              {p.url && (
                <>
                  {" · "}
                  <a href={p.url} target="_blank" rel="noreferrer" className="text-accent underline">
                    Mở bài
                  </a>
                </>
              )}
            </span>
          ) : p.status === "failed" ? (
            <span className="text-right text-danger">
              Lỗi: {p.error}
              {canRetry && (
                <>
                  {" · "}
                  <button className="underline hover:text-accent disabled:opacity-40" disabled={busy === p.id} onClick={() => retry(p.id)}>
                    Thử lại
                  </button>
                </>
              )}
            </span>
          ) : (
            <span className="text-muted">Đang đăng…</span>
          )}
        </li>
      ))}
      <ErrorText>{error}</ErrorText>
    </ul>
  );
}
