"use client";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Button, ErrorText, Spinner, api } from "@/components/ui";
import { SubscribeCard } from "@/components/billing/SubscribeCard";

type KeyState = { allowed: boolean; hasKey: boolean; lastUsedAt: string | null; mcpUrl: string };

/** Cài đặt › Kết nối Claude: a connection code and the command that adds Muse to Claude Code. */
export function McpConnect({ priceVnd }: { priceVnd: number }) {
  const [state, setState] = useState<KeyState>();
  const [command, setCommand] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const load = () => api<KeyState>("/api/mcp-key").then(setState);
  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Không đọc được"));
  }, []);

  if (!state) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  if (!state.allowed) return <SubscribeCard priceVnd={priceVnd} />;

  const create = async () => {
    if (state.hasKey && !confirm("Claude đang dùng mã cũ sẽ mất kết nối. Tạo mã mới?")) return;
    setBusy(true);
    setError(undefined);
    try {
      setCommand((await api<{ command: string }>("/api/mcp-key", { method: "POST" })).command);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được mã");
    } finally {
      setBusy(false);
    }
  };

  const used = state.lastUsedAt ? new Date(state.lastUsedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "chưa dùng";
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={state.hasKey ? "secondary" : "primary"} busy={busy} onClick={create}>
          {state.hasKey ? "Tạo mã mới" : "Tạo mã kết nối"}
        </Button>
        {state.hasKey && <span className="text-xs text-muted">Lần dùng gần nhất: {used}</span>}
      </div>
      {command && (
        <div className="flex flex-col gap-2 rounded-xl border border-accent/40 bg-accent/5 p-3">
          <p className="font-semibold">Lệnh chỉ hiện một lần. Sao chép ngay:</p>
          <code className="rounded-lg bg-card px-2 py-1.5 text-xs [overflow-wrap:anywhere]">{command}</code>
          <div>
            <CopyButton text={command} label="Sao chép lệnh" />
          </div>
          <ol className="list-decimal pl-5 text-xs leading-relaxed text-muted">
            <li>Mở Terminal (trong Claude Code hoặc cửa sổ dòng lệnh), dán lệnh rồi Enter.</li>
            <li>Khởi động lại Claude Code, rồi nói: “dựng video theo mẫu … của Muse từ thư mục …”.</li>
          </ol>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
