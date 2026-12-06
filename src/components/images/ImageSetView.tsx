"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Segmented, Spinner, api, inputClass, jsonInit } from "@/components/ui";
import { HEADLINE_MAX, POSITION_LABEL, PURPOSES, SUBLINE_MAX, type TextPosition } from "@/lib/images/purposes";
import type { ImageDTO, ImageSetDTO } from "@/lib/images/status";

const POSITIONS = (Object.keys(POSITION_LABEL) as TextPosition[]).map((p) => [p, POSITION_LABEL[p]] as const);
const busy = (s: string) => s === "queued" || s === "running";
const POLL_MS = 2500;

/** One image set: the images in their aspect, each with Tải / Tạo lại and (when the set has text) its own text editor. */
export function ImageSetView({ initial }: { initial: ImageSetDTO }) {
  const [set, setSet] = useState(initial);
  const working = busy(set.status) || set.images.some((i) => busy(i.status));

  const reload = async () => setSet(await api<ImageSetDTO>(`/api/image-sets/${set.id}`));

  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => void reload().catch(() => {}), POLL_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [working, set.id]);

  const [w, h] = set.aspectRatio.split(":");
  const cols = w === "16" ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5";

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-bold">{PURPOSES[set.purpose].label} · {set.aspectRatio}</h1>
        <p className="text-sm text-muted">“{set.prompt.length > 120 ? `${set.prompt.slice(0, 120)}…` : set.prompt}”</p>
      </div>
      {set.status === "failed" && <ErrorText>{set.error ?? "Không nghĩ được ý tưởng ảnh, vui lòng tạo bộ mới"}</ErrorText>}
      {busy(set.status) && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> Đang nghĩ {set.count} ý tưởng ảnh khác nhau…
        </p>
      )}
      <ul className={`grid grid-cols-1 gap-4 ${cols}`}>
        {set.images.map((img) => (
          <ImageCard key={img.id} img={img} set={set} ratio={`${w} / ${h}`} onChange={reload} />
        ))}
      </ul>
    </div>
  );
}

function ImageCard({ img, set, ratio, onChange }: { img: ImageDTO; set: ImageSetDTO; ratio: string; onChange: () => Promise<void> }) {
  const [headline, setHeadline] = useState(img.headline ?? "");
  const [subline, setSubline] = useState(img.subline ?? "");
  const [position, setPosition] = useState<TextPosition>(img.textPosition);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const working = busy(img.status);

  const run = async (path: string, init: RequestInit) => {
    setSending(true);
    setError(undefined);
    try {
      await api(path, init);
      await onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <li className="panel flex flex-col gap-3 p-3">
      <div className="relative flex w-full items-center justify-center overflow-hidden rounded-lg bg-card-2" style={{ aspectRatio: ratio }}>
        {img.url && !working ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img.url} alt={`Ảnh ${img.index + 1}`} className="size-full object-contain" />
        ) : working ? (
          <span className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> {img.status === "queued" ? "Đang chờ…" : "Đang tạo…"}
          </span>
        ) : (
          <p className="p-4 text-center text-sm text-danger">{img.error ?? "Lỗi, vui lòng tạo lại"}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {img.downloadUrl && !working && (
          <a href={img.downloadUrl} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">
            <Icon name="down" /> Tải
          </a>
        )}
        <Button variant="secondary" busy={sending} disabled={working} onClick={() => run(`/api/images/${img.id}/regenerate`, { method: "POST" })}>
          Tạo lại
        </Button>
      </div>
      {set.withText && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <input
            className={inputClass}
            value={headline}
            maxLength={HEADLINE_MAX}
            aria-label="Dòng chữ chính"
            placeholder="Dòng chữ chính"
            onChange={(e) => setHeadline(e.target.value)}
          />
          {set.purpose === "ad" && (
            <input
              className={inputClass}
              value={subline}
              maxLength={SUBLINE_MAX}
              aria-label="Lời kêu gọi"
              placeholder="Lời kêu gọi, ví dụ: Mua ngay"
              onChange={(e) => setSubline(e.target.value)}
            />
          )}
          <Segmented size="sm" value={position} options={POSITIONS} onChange={setPosition} />
          <Button
            variant="secondary"
            busy={sending}
            disabled={working || !img.url}
            onClick={() => run(`/api/images/${img.id}/text`, jsonInit("PUT", { headline, subline: set.purpose === "ad" ? subline : null, textPosition: position }))}
          >
            Cập nhật chữ
          </Button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}
