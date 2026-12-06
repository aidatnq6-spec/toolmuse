"use client";
import { useEffect, useState } from "react";
import { Button, ErrorText, Field, api, inputClass, jsonInit } from "@/components/ui";
import type { PublishSettingsView } from "@/lib/publish/settings";
import { PLATFORM_LABEL, PLATFORMS } from "@/lib/publish/platforms";

const MANAGE_URL = "https://app.upload-post.com/manage-users";

/** Cài đặt › Đăng tự động: Upload-Post key + profile, and which of TikTok / Fanpage / YouTube are connected. */
export function PublishSettings() {
  const [view, setView] = useState<PublishSettingsView | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [profile, setProfile] = useState("");
  const [pageId, setPageId] = useState("");
  const [busy, setBusy] = useState<"save" | "check" | null>(null);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  const show = (v: PublishSettingsView) => {
    setView(v);
    setProfile(v.profile ?? "");
    setPageId(v.facebookPageId ?? "");
  };

  useEffect(() => {
    api<PublishSettingsView>("/api/publish/settings").then(show, (e: Error) => setError(e.message));
  }, []);

  async function run(kind: "save" | "check") {
    setBusy(kind);
    setError(undefined);
    setSaved(false);
    try {
      const v =
        kind === "save"
          ? await api<PublishSettingsView>("/api/publish/settings", jsonInit("PUT", { apiKey: apiKey.trim() || undefined, profile: profile.trim(), facebookPageId: pageId.trim() || null }))
          : await api<PublishSettingsView>("/api/publish/settings/check", { method: "POST" });
      show(v);
      setApiKey("");
      setSaved(kind === "save");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const state = (p: (typeof PLATFORMS)[number]) =>
    view?.platforms.includes(p) ? { text: "Đã nối", cls: "text-ok" } : view?.reauth.includes(p) ? { text: "Cần kết nối lại", cls: "text-warn" } : { text: "Chưa nối", cls: "text-muted" };

  return (
    <div className="flex flex-col gap-3">
      <Field label="Khóa API Upload-Post" hint={view?.last4 ? `Khóa hiện tại: ••••${view.last4}. Để trống nếu giữ nguyên.` : undefined}>
        <input type="password" autoComplete="off" className={inputClass} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Dán khóa API" />
      </Field>
      <Field label="Tên hồ sơ Upload-Post">
        <input className={inputClass} value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="vd. muse" />
      </Field>
      <Field label="Mã Fanpage (không bắt buộc)" hint="Chỉ cần khi hồ sơ nối nhiều Fanpage.">
        <input className={inputClass} inputMode="numeric" value={pageId} onChange={(e) => setPageId(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button busy={busy === "save"} disabled={!!busy || !profile.trim() || (!view?.last4 && !apiKey.trim())} onClick={() => run("save")}>
          Lưu
        </Button>
        {view?.last4 && view.profile && (
          <Button variant="secondary" busy={busy === "check"} disabled={!!busy} onClick={() => run("check")}>
            Kiểm tra kết nối
          </Button>
        )}
      </div>
      {saved && <p className="text-sm text-ok">Đã lưu</p>}
      <ErrorText>{error}</ErrorText>
      {view?.profile && (
        <ul className="flex flex-col gap-1 text-sm">
          {PLATFORMS.map((p) => (
            <li key={p} className="flex justify-between">
              <span>{PLATFORM_LABEL[p]}</span>
              <span className={state(p).cls}>{state(p).text}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        Nối hoặc kết nối lại kênh tại{" "}
        <a href={MANAGE_URL} target="_blank" rel="noreferrer" className="text-accent underline">
          app.upload-post.com
        </a>
        , rồi bấm “Kiểm tra kết nối”.
      </p>
    </div>
  );
}
