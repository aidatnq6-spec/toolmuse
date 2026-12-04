"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "ok";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:opacity-90",
  secondary: "border border-border bg-card-2 hover:border-accent",
  ghost: "hover:bg-card-2",
  ok: "bg-ok text-ok-fg hover:opacity-90",
};

export function Button({
  variant = "primary",
  busy,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export const Spinner = () => (
  <span aria-hidden className="inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
);

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-border bg-card p-4 ${className}`}>{children}</div>;
}

const STATUS_TEXT = { idle: "Chưa tạo", queued: "Đang chờ", running: "Đang tạo", done: "Xong", failed: "Lỗi" } as const;
const STATUS_CLASS = {
  idle: "bg-white/5 text-muted",
  queued: "bg-amber-400/15 text-amber-300",
  running: "bg-sky-400/15 text-sky-300",
  done: "bg-emerald-400/15 text-emerald-300",
  failed: "bg-red-400/15 text-red-300",
} as const;

export function StatusBadge({ status }: { status: keyof typeof STATUS_TEXT }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[status]}`}>
      {(status === "queued" || status === "running") && <Spinner />}
      {STATUS_TEXT[status]}
    </span>
  );
}

export const ErrorText = ({ children }: { children?: ReactNode }) =>
  children ? <p className="text-sm text-red-400">{children}</p> : null;

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass = "rounded-lg border border-border bg-card-2 px-3 py-2 text-sm outline-none focus:border-accent";

/** Two-or-more option toggle (Lộ mặt | POV, Tắt | Bật …); the chosen one is yellow. */
export function Segmented<T extends string | number | boolean>({
  value,
  options,
  onChange,
  size = "md",
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="flex gap-1 rounded-lg bg-card-2 p-1">
      {options.map(([v, label]) => (
        <button
          type="button"
          key={String(v)}
          onClick={() => onChange(v)}
          className={`flex-1 rounded-md px-2 ${size === "sm" ? "py-1 text-xs" : "py-1.5 text-sm"} font-medium transition ${
            v === value ? "bg-accent text-accent-fg" : "text-muted hover:text-foreground"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Compact labelled dropdown in the sidebar style ("MẪU KỊCH BẢN ▾"). */
export function SelectField<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  id?: string;
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  /** Options shown but not choosable. */
  disabled?: (v: T) => boolean;
}) {
  return (
    <label id={id} className="flex flex-col gap-1 rounded-lg bg-card-2 px-3 py-2">
      <span className="text-[10px] font-bold uppercase tracking-wider text-accent/80">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="bg-transparent text-sm font-medium outline-none">
        {options.map(([v, l]) => (
          <option key={v} value={v} disabled={disabled?.(v)} className="bg-card">
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** fetch JSON; throws Error(message) with the server's Vietnamese error. */
export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Có lỗi, vui lòng thử lại");
  return body as T;
}

export const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
