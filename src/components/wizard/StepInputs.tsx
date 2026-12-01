"use client";
import { useState } from "react";
import { Button, Card, ErrorText, Spinner, api } from "@/components/ui";
import type { StepProps } from "@/components/wizard/Wizard";

type Kind = "character" | "product";
const SLOTS: { kind: Kind; slot: number; label: string }[] = [
  { kind: "character", slot: 0, label: "Nhân vật 1" },
  { kind: "character", slot: 1, label: "Nhân vật 2" },
  { kind: "product", slot: 0, label: "Sản phẩm 1" },
  { kind: "product", slot: 1, label: "Sản phẩm 2" },
  { kind: "product", slot: 2, label: "Sản phẩm 3" },
  { kind: "product", slot: 3, label: "Sản phẩm 4" },
];

export function StepInputs({ data, refresh, next }: StepProps) {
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
    <Card className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        Hai ô đầu là ảnh nhân vật, các ô sau là ảnh sản phẩm. Ô nào không có thì để trống (cần ít nhất 1 ảnh sản phẩm). Nhận JPG, PNG, WebP tối đa 10 MB.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
        {SLOTS.map(({ kind, slot, label }) => {
          const asset = byKind(kind)[slot];
          const slotKey = `${kind}-${slot}`;
          return (
            <div key={slotKey} className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted">{label}</span>
              {asset ? (
                <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset.url} alt={label} className="size-full object-cover" />
                  <button
                    onClick={() => remove(asset.id)}
                    className="absolute right-1 top-1 rounded-full bg-black/70 px-2 text-sm text-white"
                    aria-label={`Xóa ${label}`}
                  >
                    ×
                  </button>
                </div>
              ) : (
                <label className="flex aspect-[3/4] cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-border text-2xl text-muted hover:border-accent">
                  {uploading === slotKey ? <Spinner /> : "+"}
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
      <ErrorText>{error}</ErrorText>
      <Button className="self-end" disabled={!byKind("product").length} onClick={next}>
        Tiếp tục
      </Button>
    </Card>
  );
}
