"use client";
import { useState } from "react";
import { ErrorText, api, jsonInit } from "@/components/ui";
import type { StudioProps } from "@/components/studio/Studio";

type Kit = { id: string; name: string; primary: string; accent: string };

const Swatches = ({ primary, accent }: { primary: string; accent: string }) => (
  <span className="inline-flex shrink-0 overflow-hidden rounded-full border border-border">
    <span className="h-3.5 w-3.5" style={{ background: primary }} />
    <span className="h-3.5 w-3.5" style={{ background: accent }} />
  </span>
);

/** Shows the project's brand kit and lets the user switch it or turn it off. */
export function BrandPicker({ data, refresh }: Pick<StudioProps, "data" | "refresh">) {
  const [kits, setKits] = useState<Kit[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = data.brandKit;
  // Only a user with no kits at all gets the "no kit yet" wording; otherwise the project simply opted out.
  const hasKits = kits === null ? data.hasBrandKits !== false : kits.length > 0;

  async function toggle() {
    setError("");
    if (open) return setOpen(false);
    setOpen(true);
    if (kits) return;
    try {
      setKits((await api<{ kits: Kit[] }>("/api/brand/kits")).kits);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách thương hiệu");
      setOpen(false);
    }
  }

  async function choose(brandKitId: string | null) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/projects/${data.project.id}/brand`, jsonInit("PUT", { brandKitId }));
      await refresh();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đổi được thương hiệu");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative mb-3 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">Thương hiệu:</span>
      {current ? (
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Swatches primary={current.primary} accent={current.accent} />
          {current.name}
        </span>
      ) : (
        <span className="text-muted">{hasKits ? "Không dùng thương hiệu" : "Chưa có thương hiệu — Muse dùng kiểu mặc định"}</span>
      )}
      <button type="button" onClick={toggle} disabled={busy} className="rounded-lg border border-border px-2 py-0.5 text-xs hover:bg-card-2 disabled:opacity-50">
        Đổi
      </button>
      {open && kits && (
        <ul className="absolute left-0 top-full z-20 mt-1 min-w-56 rounded-xl border border-border bg-card p-1 shadow-lg">
          {kits.map((k) => (
            <li key={k.id}>
              <button type="button" disabled={busy} onClick={() => choose(k.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-card-2 disabled:opacity-50">
                <Swatches primary={k.primary} accent={k.accent} />
                <span className="truncate">{k.name}</span>
                {k.id === current?.id && <span className="ml-auto text-xs text-muted">đang dùng</span>}
              </button>
            </li>
          ))}
          <li>
            <button type="button" disabled={busy} onClick={() => choose(null)} className="w-full rounded-lg px-2 py-1.5 text-left text-muted hover:bg-card-2 disabled:opacity-50">
              Không dùng thương hiệu
            </button>
          </li>
        </ul>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}
