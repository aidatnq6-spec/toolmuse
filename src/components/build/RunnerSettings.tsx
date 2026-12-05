"use client";
import { useCallback, useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Button, ErrorText, Spinner, api, jsonInit } from "@/components/ui";
import type { RunnerView } from "@/components/build/TemplateBuildForm";

const POLL_MS = 15_000;

function Tile({ label, value, tone }: { label: string; value: string; tone: "ok" | "warn" | "muted" }) {
  const cls = { ok: "text-ok", warn: "text-warn", muted: "text-muted" }[tone];
  return (
    <div className="rounded-xl bg-card-2 p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`text-sm font-semibold ${cls}`}>{value}</p>
    </div>
  );
}

/** Cài đặt › Máy dựng: connect the build machine, see what it has, choose which templates show on Tạo Video. */
export function RunnerSettings() {
  const [runner, setRunner] = useState<RunnerView | null>();
  const [token, setToken] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    setRunner((await api<{ runner: RunnerView | null }>("/api/runners")).runner);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Không đọc được máy dựng"));
    const t = setInterval(() => load().catch(() => {}), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  const newToken = async () => {
    if (runner && !confirm("Máy dựng đang dùng mã cũ sẽ mất kết nối. Tạo mã mới?")) return;
    setBusy("token");
    setError(undefined);
    try {
      setToken((await api<{ token: string }>("/api/runners", { method: "POST" })).token);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được mã");
    } finally {
      setBusy(null);
    }
  };

  const setHidden = async (id: string, hidden: boolean) => {
    setBusy(id);
    setError(undefined);
    try {
      await api(`/api/runners/templates/${encodeURIComponent(id)}`, jsonInit("PUT", { hidden }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(null);
    }
  };

  if (runner === undefined) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const m = runner?.machine ?? {};
  const seen = !!runner?.lastSeenAt;
  const state = !runner || !seen ? { value: "Chưa kết nối", tone: "muted" as const } : runner.online ? { value: "Sẵn sàng", tone: "ok" as const } : { value: "Đang tắt", tone: "warn" as const };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Trạng thái" value={state.value} tone={state.tone} />
        <Tile label="Claude Code" value={!seen ? "—" : m.claude ? "Đã cài" : "Chưa cài"} tone={!seen ? "muted" : m.claude ? "ok" : "warn"} />
        <Tile label="Card đồ họa" value={!seen ? "—" : (m.gpu ?? "Không thấy")} tone={!seen ? "muted" : m.gpu ? "ok" : "warn"} />
        <Tile label="DaVinci Resolve" value={!seen ? "—" : m.resolveRunning ? "Đang mở" : "Chưa mở"} tone={!seen ? "muted" : m.resolveRunning ? "ok" : "muted"} />
      </div>
      {runner && seen && <p className="text-xs text-muted">Máy: {runner.name}</p>}

      <div className="flex flex-col gap-2">
        <div>
          <Button variant={runner ? "secondary" : "primary"} busy={busy === "token"} onClick={newToken}>
            {runner ? "Tạo mã mới" : "Tạo mã kết nối"}
          </Button>
        </div>
        {token && (
          <div className="flex flex-col gap-2 rounded-xl border border-accent/40 bg-accent/5 p-3 text-sm">
            <p className="font-semibold">Mã chỉ hiện một lần. Sao chép ngay:</p>
            <code className="rounded-lg bg-card px-2 py-1.5 text-xs [overflow-wrap:anywhere]">{token}</code>
            <div>
              <CopyButton text={`MUSE_RUNNER_TOKEN=${token}`} label="Sao chép dòng cho .env" />
            </div>
            <ol className="list-decimal pl-5 text-xs leading-relaxed text-muted">
              <li>
                Trên máy dựng, mở file <code>.env</code> trong thư mục Muse và thêm dòng <code>MUSE_RUNNER_TOKEN=&lt;mã&gt;</code>.
              </li>
              <li>
                Chạy <code>npm run runner</code>. Trong vòng 30 giây, trạng thái ở trên chuyển sang “Sẵn sàng”.
              </li>
            </ol>
          </div>
        )}
      </div>

      {runner && runner.templates.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">Mẫu trên máy dựng</h3>
          <ul className="divide-y divide-border border-t border-border">
            {runner.templates.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="mr-auto min-w-0 [overflow-wrap:anywhere]">
                  <span className="font-medium">{t.name}</span>
                  {t.version && <span className="text-muted"> · v{t.version}</span>}
                  <span className="text-muted"> · {t.input === "footage" ? "Từ cảnh quay" : "Từ kịch bản"}</span>
                  {t.needsResolve && <span className="ml-1.5 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] text-warn">Cần mở Resolve</span>}
                </span>
                <label className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" checked={!t.hidden} disabled={busy === t.id} onChange={(e) => setHidden(t.id, !e.target.checked)} />
                  Hiện
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
