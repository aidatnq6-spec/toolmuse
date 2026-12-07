"use client";
import { useCallback, useEffect, useState } from "react";
import { Button, ErrorText, api } from "@/components/ui";
import { KitForm, bundledCss, fontLabel, type BundledOption } from "@/components/brand/KitForm";
import type { FontDTO, KitDTO } from "@/lib/brand/view";

const MAX_KITS = 10;

type FontsRes = { bundled: BundledOption[]; uploaded: FontDTO[] };

/** Cài đặt › Thương hiệu: brand kits (logo, colours, fonts) and the user's uploaded fonts. */
export function BrandSettings() {
  const [kits, setKits] = useState<KitDTO[] | null>(null);
  const [bundled, setBundled] = useState<BundledOption[]>([]);
  const [uploaded, setUploaded] = useState<FontDTO[]>([]);
  const [editing, setEditing] = useState<KitDTO | "new" | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [k, f] = await Promise.all([api<{ kits: KitDTO[] }>("/api/brand/kits"), api<FontsRes>("/api/brand/fonts")]);
    setKits(k.kits);
    setBundled(f.bundled);
    setUploaded(f.uploaded);
  }, []);

  useEffect(() => {
    load().catch((e: Error) => setError(e.message));
  }, [load]);

  async function act(id: string, fn: () => Promise<unknown>) {
    setBusyId(id);
    setError("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi, vui lòng thử lại");
    } finally {
      setBusyId(null);
    }
  }

  const setDefault = (k: KitDTO) =>
    act(k.id, () => api(`/api/brand/kits/${k.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ isDefault: true }) }));
  const removeKit = (k: KitDTO) => {
    if (!confirm(`Xóa thương hiệu “${k.name}”?`)) return;
    void act(k.id, () => api(`/api/brand/kits/${k.id}`, { method: "DELETE" }));
  };
  const removeFont = (f: FontDTO) => {
    if (!confirm(`Xóa font “${f.family}”?`)) return;
    void act(f.id, () => api(`/api/brand/fonts/${f.id}`, { method: "DELETE" }));
  };

  const atLimit = (kits?.length ?? 0) >= MAX_KITS;
  // Bundled files are named <Family without spaces>-Regular/Bold.ttf (see BUNDLED_FONTS).
  const css = bundled
    .map((f) => {
      const file = f.family.replace(/ /g, "");
      return (
        `@font-face{font-family:"${bundledCss(f.id)}";font-weight:400;src:url(/api/brand/fonts/bundled/${file}-Regular.ttf)}` +
        `@font-face{font-family:"${bundledCss(f.id)}";font-weight:700;src:url(/api/brand/fonts/bundled/${file}-Bold.ttf)}`
      );
    })
    .join("");

  return (
    <div className="flex flex-col gap-4">
      <style>{css}</style>
      {kits === null ? (
        <p className="text-sm text-muted">{error ? "" : "Đang tải…"}</p>
      ) : kits.length === 0 ? (
        <p className="text-sm text-muted">Chưa có thương hiệu — Muse dùng kiểu mặc định</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {kits.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
              <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white">
                {k.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={k.logoUrl} alt="" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-xs text-muted">Logo</span>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-semibold">{k.name}</span>
                  {k.isDefault && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent">★ Mặc định</span>}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                  <span className="inline-flex gap-1">
                    {[k.primary, k.accent, k.text].map((c, i) => (
                      <span key={i} title={c} className="size-4 rounded-full border border-border" style={{ background: c }} />
                    ))}
                  </span>
                  <span>
                    {fontLabel(k.headingFont, bundled, uploaded)} / {fontLabel(k.bodyFont, bundled, uploaded)}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" className="min-h-8 px-3 py-1" onClick={() => setEditing(k)} disabled={busyId === k.id}>
                  Sửa
                </Button>
                {!k.isDefault && (
                  <Button variant="secondary" className="min-h-8 px-3 py-1" onClick={() => setDefault(k)} busy={busyId === k.id}>
                    Đặt mặc định
                  </Button>
                )}
                <Button variant="ghost" className="min-h-8 px-3 py-1 text-danger" onClick={() => removeKit(k)} disabled={busyId === k.id}>
                  Xóa
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <KitForm
          key={editing === "new" ? "new" : editing.id}
          kit={editing === "new" ? null : editing}
          bundled={bundled}
          uploaded={uploaded}
          onFontUploaded={(f) => setUploaded((u) => [...u, f])}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
          onChanged={load}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <div className="flex items-center gap-3">
          <Button onClick={() => setEditing("new")} disabled={atLimit || kits === null}>
            + Thêm thương hiệu
          </Button>
          {atLimit && <span className="text-sm text-muted">Tối đa {MAX_KITS} thương hiệu</span>}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Font đã tải lên</h3>
        {uploaded.length === 0 ? (
          <p className="text-sm text-muted">Chưa có font riêng. Chọn “Tải font riêng…” khi sửa thương hiệu (.ttf hoặc .otf, tối đa 5 MB, tối đa 10 font).</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {uploaded.map((f) => (
              <li key={f.id} className="flex items-center gap-3 text-sm">
                <span className="font-medium">{f.family}</span>
                <span className="truncate text-xs text-muted">{f.fileName}</span>
                <Button variant="ghost" className="ml-auto min-h-8 px-3 py-1 text-danger" onClick={() => removeFont(f)} disabled={busyId === f.id}>
                  Xóa
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
