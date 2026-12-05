"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ErrorText, Spinner, api, jsonInit } from "@/components/ui";
import { TRIAL_NO_PRIVATE } from "@/lib/library/access";
import type { Scope, TemplateRow } from "@/lib/library/templates";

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
export function TemplateLibrary({ scope, canUpload = true, expired = false }: { scope: Scope; canUpload?: boolean; expired?: boolean }) {
  const [rows, setRows] = useState<TemplateRow[]>();
  const [pct, setPct] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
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

  return (
    <div className="flex flex-col gap-3">
      {scope === "shared" && <p className="text-xs text-warn">Chỉ tải lên mẫu bạn có quyền bán.</p>}
      {!canUpload && <p className="rounded-xl bg-card-2 px-3 py-2 text-sm text-muted">{expired ? "Thuê bao đã hết hạn: vẫn xem và xóa được mẫu, gia hạn để tải mẫu mới." : TRIAL_NO_PRIVATE}</p>}
      {canUpload && (
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button busy={pct !== null} onClick={() => input.current?.click()}>
          Tải zip mẫu
        </Button>
        {pct !== null && <span className="text-xs text-muted">Đang tải lên {pct}%…</span>}
        {note && <span className="text-xs text-ok">{note}</span>}
      </div>
      )}
      {canUpload && <p className="text-xs text-muted">Zip tối đa 200 MB, có SKILL.md (và concept.json nếu có). Mỗi lần tải là một phiên bản mới.</p>}
      <ErrorText>{error}</ErrorText>

      {rows === undefined ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">Chưa có mẫu nào.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {rows.map((t) => (
            <li key={t.id} className="flex flex-col gap-1.5 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-auto min-w-0 [overflow-wrap:anywhere]">
                  <span className="font-semibold">{t.name}</span>
                  <span className="text-muted"> · {t.slug} · {t.input === "footage" ? "Từ cảnh quay" : "Từ kịch bản"}</span>
                </span>
                <label className="flex items-center gap-1.5 text-xs">
                  Phiên bản
                  <select
                    className="rounded-md border border-border bg-card px-1.5 py-1 text-xs"
                    value={t.current?.id ?? ""}
                    disabled={busy === t.id + "ver"}
                    onChange={(e) => change(t.id, { currentVersionId: e.target.value }, "ver")}
                  >
                    {t.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.version}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" checked={t.enabled} disabled={busy === t.id + "on"} onChange={(e) => change(t.id, { enabled: e.target.checked }, "on")} />
                  Bật
                </label>
                {scope === "mine" && (
                  <Button variant="ghost" className="min-h-8 px-2 text-xs text-danger" busy={busy === t.id + "del"} onClick={() => remove(t)}>
                    Xóa
                  </Button>
                )}
              </div>
              {t.subtitle && <p className="text-xs text-muted">{t.subtitle}</p>}
              {t.requirements.length > 0 && <p className="text-xs text-muted">Máy cần: {t.requirements.join(" · ")}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
