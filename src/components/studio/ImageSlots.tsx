"use client";
import { useState } from "react";
import { ErrorText, Notice, Spinner, api } from "@/components/ui";
import type { ProjectStatusDTO } from "@/lib/project/status";

type Kind = "character" | "product";
const SLOTS: { kind: Kind; slot: number; label: string }[] = [
  { kind: "character", slot: 0, label: "Nhân vật 1" },
  { kind: "character", slot: 1, label: "Nhân vật 2" },
  { kind: "product", slot: 0, label: "Sản phẩm 1" },
  { kind: "product", slot: 1, label: "Sản phẩm 2" },
  { kind: "product", slot: 2, label: "Sản phẩm 3" },
  { kind: "product", slot: 3, label: "Sản phẩm 4" },
];

/** Two character slots then four product slots; empty ones stay empty. */
export function ImageSlots({ data, refresh }: { data: ProjectStatusDTO; refresh: () => Promise<void> }) {
  const [error, setError] = useState<string>();
  const [uploading, setUploading] = useState<string | null>(null);
  const id = data.project.id;
  const byKind = (k: Kind) => data.assets.filter((a) => a.kind === k);

  async function upload(kind: Kind, slotKey: string, file: File) {
    setError(undefined);
    setUploading(slotKey);
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", file);
    try {
      await api(`/api/projects/${id}/assets`, { method: "POST", body: form });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(null);
    }
  }

  async function remove(assetId: string) {
    await api(`/api/projects/${id}/assets?assetId=${assetId}`, { method: "DELETE" }).catch((e) => setError(e.message));
    await refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        {SLOTS.map(({ kind, slot, label }) => {
          const asset = byKind(kind)[slot];
          const slotKey = `${kind}-${slot}`;
          return (
            <div key={slotKey} className="relative aspect-square overflow-hidden rounded-lg border border-border bg-card-2">
              {asset ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset.url} alt={label} className="size-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 py-0.5 text-center text-[10px] text-white">{label}</span>
                  <button onClick={() => remove(asset.id)} className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-xs text-white" aria-label={`Xóa ${label}`}>
                    ×
                  </button>
                </>
              ) : (
                <label className="flex size-full cursor-pointer flex-col items-center justify-center gap-1 text-muted hover:text-accent">
                  {uploading === slotKey ? <Spinner /> : <span className="text-xl leading-none">+</span>}
                  <span className="text-[10px]">{label}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={!!uploading || byKind(kind).length !== slot}
                    onChange={(e) => e.target.files?.[0] && upload(kind, slotKey, e.target.files[0])}
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] leading-snug text-muted">Ảnh nhân vật, sản phẩm chụp rõ, nền gọn, đúng mặt hàng thì video ra đẹp hơn. JPG, PNG, WebP tối đa 10 MB.</p>
      <Notice>Chỉ dùng ảnh người thật khi người đó đã đồng ý.</Notice>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
