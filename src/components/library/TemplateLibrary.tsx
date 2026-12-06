"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Spinner, api, jsonInit } from "@/components/ui";
import { TRIAL_NO_PRIVATE } from "@/lib/library/access";
import type { Scope, TemplateRow } from "@/lib/library/templates";
import { FILTER_LABEL, filterCounts, filterTemplates, showSlug, versionLabel, type LibraryFilter } from "@/lib/library/view";

/** PUT with upload progress (fetch has none). */
function putWithProgress(url: string, file: File, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", "application/zip");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error("Không tải được zip lên kho")));
    xhr.onerror = () => reject(new Error("Không tải được zip lên kho"));
    xhr.send(file);
  });
}

/** Upload skill zips and manage templates: the shared library (admins) or the user's own. */
/** Same limit as the server's ZIP_MAX_BYTES (not imported: that module pulls the zip reader into the page). */
const ZIP_LIMIT = 200 * 1024 * 1024;

/** `canUpload` false (a trial, or an expired subscription) keeps the list but hides uploading. */
/** `header` (title + description) sits left of the upload button. */
export function TemplateLibrary({ scope, canUpload = true, expired = false, header }: { scope: Scope; canUpload?: boolean; expired?: boolean; header?: ReactNode }) {
  const [rows, setRows] = useState<TemplateRow[]>();
  const [pct, setPct] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setRows((await api<{ templates: TemplateRow[] }>(`/api/library/templates?scope=${scope}`)).templates);
  }, [scope]);
  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Không đọc được thư viện"));
  }, [load]);

  const upload = async (file: File) => {
    setError(undefined);
    setNote(undefined);
    if (!file.name.toLowerCase().endsWith(".zip")) return setError("Chọn file .zip của skill");
    if (file.size > ZIP_LIMIT) return setError("Zip quá 200 MB");
    setPct(0);
    try {
      const { key, uploadUrl } = await api<{ key: string; uploadUrl: string }>("/api/library/uploads", jsonInit("POST", { scope, size: file.size }));
      await putWithProgress(uploadUrl, file, setPct);
      setPct(100);
      const r = await api<{ version: string; warning?: string }>("/api/library/uploads/confirm", jsonInit("POST", { scope, key }));
      setNote(`Đã thêm phiên bản ${r.version}.${r.warning ? ` ${r.warning}.` : ""}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được mẫu");
    } finally {
      setPct(null);
      if (input.current) input.current.value = "";
    }
  };

  const change = async (id: string, body: object, what: string) => {
    setBusy(id + what);
    setError(undefined);
    try {
      await api(`/api/library/templates/${id}`, jsonInit("PATCH", body));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (t: TemplateRow) => {
    if (!confirm(`Xóa mẫu "${t.name}" và mọi phiên bản của nó?`)) return;
    setBusy(t.id + "del");
    try {
      await api(`/api/library/templates/${t.id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xóa được");
    } finally {
      setBusy(null);
    }
  };

  const counts = rows ? filterCounts(rows) : null;
  const shown = rows ? filterTemplates(rows, filter) : [];

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0">{header}</div>
        {canUpload && (
          <>
            <input ref={input} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            <Button busy={pct !== null} onClick={() => input.current?.click()}>
              <Icon name="up" className="size-4" />
              Tải zip mẫu
            </Button>
          </>
        )}
      </div>

      {canUpload ? (
        <p className="flex flex-wrap gap-x-2 text-xs text-muted">
          {scope === "shared" && <span className="font-medium text-warn">Chỉ tải mẫu bạn có quyền bán ·</span>}
          <span>Zip tối đa 200 MB, có SKILL.md (và concept.json nếu có) · mỗi lần tải là một phiên bản mới.</span>
        </p>
      ) : (
        <p className="rounded-xl bg-card-2 px-3 py-2 text-sm text-muted">{expired ? "Thuê bao đã hết hạn: vẫn xem và xóa được mẫu, gia hạn để tải mẫu mới." : TRIAL_NO_PRIVATE}</p>
      )}
      {pct !== null && (
        <div className="flex items-center gap-3 text-xs text-muted">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-2">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </div>
          Đang tải lên {pct}%…
        </div>
      )}
      {note && <p className="text-xs text-ok">{note}</p>}
      <ErrorText>{error}</ErrorText>

      {rows === undefined ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <p className="rounded-xl bg-card-2 p-6 text-center text-sm text-muted">Chưa có mẫu nào.</p>
      ) : (
        <>
          <div role="group" aria-label="Lọc mẫu" className="flex flex-wrap gap-2">
            {(Object.keys(FILTER_LABEL) as LibraryFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  filter === f ? "bg-accent text-accent-fg" : "bg-card-2 text-muted hover:text-foreground"
                }`}
              >
                {FILTER_LABEL[f]} {counts![f]}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="text-sm text-muted">Không có mẫu nào ở mục này.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
              {shown.map((t) => (
                <li key={t.id} className={`flex flex-col rounded-xl border border-border bg-card transition ${t.enabled ? "" : "opacity-60"}`}>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <h3 className="font-bold leading-snug">{t.name}</h3>
                      {showSlug(t.name, t.slug) && <p className="font-mono text-xs text-muted">{t.slug}</p>}
                    </div>
                    <span
                      className={`w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        t.input === "footage" ? "bg-accent/10 text-accent" : "bg-ok-soft text-ok"
                      }`}
                    >
                      {t.input === "footage" ? "Từ cảnh quay" : "Từ kịch bản"}
                    </span>
                    {t.subtitle && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted" title={t.subtitle}>
                        {t.subtitle}
                      </p>
                    )}
                    {t.requirements.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 text-[11px]">
                        <span className="text-muted">Máy cần:</span>
                        {t.requirements.map((r) => (
                          <span key={r} className="rounded-md bg-card-2 px-1.5 py-0.5">
                            {r}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2.5 text-xs">
                    <label className="flex min-w-0 items-center gap-1.5">
                      <span className="sr-only">Phiên bản</span>
                      <select
                        className="min-w-0 rounded-md border border-border bg-card px-1.5 py-1 text-xs font-medium"
                        value={t.current?.id ?? ""}
                        disabled={busy === t.id + "ver"}
                        onChange={(e) => change(t.id, { currentVersionId: e.target.value }, "ver")}
                      >
                        {t.versions.map((v) => (
                          <option key={v.id} value={v.id}>
                            {versionLabel(v.version)}
                          </option>
                        ))}
                      </select>
                      {t.versions.length > 1 && <span className="text-muted">({t.versions.length} bản)</span>}
                    </label>
                    {scope === "mine" && (
                      <Button variant="ghost" className="min-h-8 px-2 text-xs text-danger" busy={busy === t.id + "del"} onClick={() => remove(t)}>
                        Xóa
                      </Button>
                    )}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={t.enabled}
                      aria-label={`Bật mẫu ${t.name}`}
                      disabled={busy === t.id + "on"}
                      onClick={() => change(t.id, { enabled: !t.enabled }, "on")}
                      className="ml-auto flex items-center gap-2 font-semibold disabled:opacity-50"
                    >
                      <span className={`relative h-5 w-9 rounded-full transition ${t.enabled ? "bg-ok" : "bg-border"}`}>
                        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${t.enabled ? "left-[18px]" : "left-0.5"}`} />
                      </span>
                      {t.enabled ? "Đang bật" : "Đang tắt"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
