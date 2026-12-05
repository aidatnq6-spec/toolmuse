"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export function AuthForm({ mode }: { mode: "dang-nhap" | "dang-ky" }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const title = mode === "dang-nhap" ? "Đăng nhập Muse" : "Tạo tài khoản Muse";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const res = await fetch(`/api/auth/${mode}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
    });
    setBusy(false);
    if (res.ok) router.push("/du-an");
    else setError((await res.json()).error ?? "Có lỗi, vui lòng thử lại");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">
      <div className="panel flex flex-col gap-5 p-6">
      <p className="flex items-center gap-3 text-2xl font-bold">
        <span aria-hidden className="flex size-10 items-center justify-center rounded-lg bg-brand">M</span>
        Muse
      </p>
      <h1 className="text-xl font-semibold">{title}</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <input name="email" type="email" required placeholder="Email" className="rounded-lg border border-border bg-card px-3 py-2" />
        <input name="password" type="password" required minLength={8} placeholder="Mật khẩu (ít nhất 8 ký tự)" className="rounded-lg border border-border bg-card px-3 py-2" />
        {error && <p className="text-sm text-danger">{error}</p>}
        <button disabled={busy} className="rounded-md bg-accent px-3 py-2 font-medium text-accent-fg disabled:opacity-50">
          {busy ? "Đang xử lý…" : mode === "dang-nhap" ? "Đăng nhập" : "Đăng ký"}
        </button>
      </form>
      <p className="text-sm">
        {mode === "dang-nhap" ? <>Chưa có tài khoản? <Link className="underline" href="/dang-ky">Đăng ký</Link></> : <>Đã có tài khoản? <Link className="underline" href="/dang-nhap">Đăng nhập</Link></>}
      </p>
      </div>
    </main>
  );
}
