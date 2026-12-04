"use client";
import { useState } from "react";

export function ApiKeyForm({ initialLast4, provider = "google" }: { initialLast4: string | null; provider?: "google" | "openrouter" }) {
  const [last4, setLast4] = useState(initialLast4);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMsg(null);
    const res = await fetch(provider === "openrouter" ? "/api/api-key?provider=openrouter" : "/api/api-key", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ apiKey: new FormData(form).get("apiKey") }),
    });
    const body = await res.json();
    setBusy(false);
    if (res.ok) {
      setLast4(body.last4);
      form.reset();
      setMsg({ ok: true, text: "Đã lưu key" });
    } else setMsg({ ok: false, text: body.error });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <p className="text-sm">Key hiện tại: {last4 ? <code>••••{last4}</code> : "chưa có"}</p>
      <input name="apiKey" type="password" required autoComplete="off" placeholder="Dán API key mới" className="rounded-lg border border-border bg-card px-3 py-2" />
      {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</p>}
      <button disabled={busy} className="self-start rounded-md bg-accent px-4 py-2 font-medium text-accent-fg disabled:opacity-50">
        {busy ? "Đang kiểm tra key…" : "Lưu key"}
      </button>
    </form>
  );
}
