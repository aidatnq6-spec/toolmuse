"use client";
import { settingsHref } from "@/lib/settings-tabs";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText, Field, Spinner, api, inputClass, jsonInit } from "@/components/ui";
import type { KitDTO } from "@/lib/brand/view";
import type { TemplateInfo } from "@/lib/build/catalog";
import { LibraryTemplates } from "@/components/library/LibraryTemplates";

export type RunnerTemplate = TemplateInfo & { hidden: boolean };
export type RunnerView = {
  name: string;
  online: boolean;
  lastSeenAt: string | null;
  machine: { claude?: boolean; gpu?: string | null; resolveRunning?: boolean };
  templates: RunnerTemplate[];
};

export const SETTINGS_RUNNER_HREF = settingsHref("may-dung");

/** "Mẫu dựng" on Tạo Video: Muse's templates for Claude Code (if the user has access), then the build machine's. */
export function TemplateBuildForm() {
  return (
    <div className="flex flex-col gap-6">
      <LibraryTemplates />
      <MachineBuildForm />
    </div>
  );
}

/** Pick one of the build machine's templates, give it its input, send it. */
function MachineBuildForm() {
  const router = useRouter();
  const [runner, setRunner] = useState<RunnerView | null>();
  const [picked, setPicked] = useState<string>();
  const [folder, setFolder] = useState("");
  const [script, setScript] = useState("");
  const [note, setNote] = useState("");
  const [kits, setKits] = useState<KitDTO[]>([]);
  const [kitId, setKitId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api<{ runner: RunnerView | null }>("/api/runners")
      .then((r) => setRunner(r.runner))
      .catch((e) => {
        setRunner(null);
        setError(e instanceof Error ? e.message : "Không đọc được máy dựng");
      });
    // The kit select is optional: without the list the build simply uses Muse's default.
    api<{ kits: KitDTO[] }>("/api/brand/kits")
      .then(({ kits }) => {
        setKits(kits);
        setKitId(kits.find((k) => k.isDefault)?.id ?? "");
      })
      .catch(() => {});
  }, []);

  if (runner === undefined) return <Spinner />;
  if (runner === null)
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p>Chưa kết nối máy dựng.</p>
        <Link href={SETTINGS_RUNNER_HREF} className="font-medium text-accent underline">
          Vào Cài đặt › Máy dựng
        </Link>
        <ErrorText>{error}</ErrorText>
      </div>
    );

  const templates = runner.templates.filter((t) => !t.hidden);
  const template = templates.find((t) => t.id === picked);
  const footage = template?.input === "footage";
  const ready = !!template && (footage ? !!folder.trim() : !!script.trim());

  const submit = async () => {
    if (!template) return;
    setBusy(true);
    setError(undefined);
    try {
      const body = { templateId: template.id, ...(footage ? { folder } : {}), ...(script.trim() ? { script } : {}), ...(note.trim() ? { note } : {}), ...(kitId !== undefined ? { brandKitId: kitId || null } : {}) };
      const { projectId } = await api<{ projectId: string }>("/api/builds", jsonInit("POST", body));
      router.push(`/du-an/${projectId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gửi được máy dựng");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {!runner.online && <p className="rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">Máy dựng đang tắt. Việc sẽ chờ đến khi máy bật.</p>}

      {templates.length === 0 ? (
        <p className="text-sm text-muted">
          Máy dựng chưa có mẫu nào đang hiện.{" "}
          <Link href={SETTINGS_RUNNER_HREF} className="text-accent underline">
            Xem trong Cài đặt › Máy dựng
          </Link>
        </p>
      ) : (
        <div role="group" aria-label="Chọn mẫu dựng" className="grid gap-3 sm:grid-cols-2">
          {templates.map((t) => {
            const on = t.id === picked;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => setPicked(t.id)}
                className={`flex flex-col items-start gap-1 rounded-xl border-2 p-3 text-left transition ${on ? "border-accent bg-accent/5" : "border-border hover:border-accent/50"}`}
              >
                <span className="text-sm font-bold">{t.name}</span>
                {t.subtitle && <span className="text-xs leading-snug text-muted">{t.subtitle}</span>}
                <span className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded-full bg-accent/10 px-2 py-0.5 text-accent">{t.input === "footage" ? "Từ cảnh quay" : "Từ kịch bản"}</span>
                  {t.badge && <span className="rounded-full bg-border/60 px-2 py-0.5">{t.badge}</span>}
                  {t.needsResolve && runner.machine.resolveRunning === false && (
                    <span className="rounded-full bg-warn-soft px-2 py-0.5 text-warn">Cần mở DaVinci Resolve</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {template && (
        <div className="flex flex-col gap-3">
          {footage ? (
            <>
              <Field label="Thư mục cảnh quay trên máy dựng">
                <input className={inputClass} value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="Ví dụ: E:\Quay\Khach-A" maxLength={500} />
              </Field>
              <Field label="Kịch bản (không bắt buộc)">
                <textarea className={inputClass} rows={4} value={script} onChange={(e) => setScript(e.target.value)} maxLength={20000} />
              </Field>
            </>
          ) : (
            <Field label="Kịch bản hoặc chủ đề">
              <textarea className={inputClass} rows={5} value={script} onChange={(e) => setScript(e.target.value)} maxLength={20000} />
            </Field>
          )}
          <Field label="Ghi chú">
            <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </Field>
          {kits.length > 0 ? (
            <Field label="Thương hiệu">
              <select className={inputClass} value={kitId ?? ""} onChange={(e) => setKitId(e.target.value)}>
                {kits.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
                <option value="">Không dùng thương hiệu</option>
              </select>
            </Field>
          ) : (
            <p className="text-xs text-muted">Chưa có thương hiệu — Muse dùng kiểu mặc định</p>
          )}
          <div className="flex items-center gap-3">
            <Button busy={busy} disabled={!ready} onClick={submit}>
              Gửi máy dựng
            </Button>
            <ErrorText>{error}</ErrorText>
          </div>
        </div>
      )}
    </div>
  );
}
