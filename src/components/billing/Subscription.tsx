"use client";
import { useCallback, useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Button, ErrorText, Spinner, api, jsonInit } from "@/components/ui";
import { accessLabel, vnDate, vnd } from "@/lib/billing/labels";
import type { BillingStatus, OrderView } from "@/lib/billing/orders";
import { TRIAL_DAYS } from "@/lib/billing/trial";

/** The status as it arrives over JSON: dates are strings. */
type Status = Omit<BillingStatus, "access"> & { access: Omit<BillingStatus["access"], "until"> & { until: string | null } };

const time = (s: string) => new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });

function Qr({ order }: { order: OrderView }) {
  const row = (label: string, value: string, copy?: boolean) => (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-28 text-muted">{label}</span>
      <span className="mr-auto font-semibold [overflow-wrap:anywhere]">{value}</span>
      {copy && <CopyButton text={value} label="Sao chép" />}
    </div>
  );
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-accent/40 bg-accent/5 p-4 sm:flex-row">
      {/* eslint-disable-next-line @next/next/no-img-element -- remote QR image from vietqr.app */}
      <img src={order.qrUrl} alt={`Mã QR chuyển ${vnd(order.amountVnd)}`} className="size-56 shrink-0 self-center rounded-lg bg-white" />
      <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
        <p className="font-semibold">Quét QR bằng app ngân hàng, hoặc chuyển khoản tay:</p>
        {row("Ngân hàng", order.bank.code)}
        {row("Số tài khoản", order.bank.account, true)}
        {row("Chủ tài khoản", order.bank.holder)}
        {row("Số tiền", vnd(order.amountVnd))}
        {row("Nội dung", order.code, true)}
        <p className="text-xs text-muted">
          Giữ đúng nội dung {order.code} để Muse tự gia hạn. Đơn {order.plan}, hiệu lực đến {time(order.expiresAt)}. Trang tự cập nhật khi nhận được tiền.
        </p>
      </div>
    </div>
  );
}

/** Cài đặt › Thuê bao: status, trial, buying a plan by QR transfer, and payment history. */
export function Subscription() {
  const [status, setStatus] = useState<Status>();
  const [order, setOrder] = useState<OrderView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [paidNote, setPaidNote] = useState<string>();

  const load = useCallback(async () => {
    const s = await api<Status>("/api/billing/status");
    setStatus(s);
    return s;
  }, []);
  useEffect(() => {
    load()
      .then((s) => setOrder(s.openOrder))
      .catch((e) => setError(e instanceof Error ? e.message : "Không đọc được thuê bao"));
  }, [load]);

  // While an order is open, ask every 5 seconds whether the money has arrived.
  useEffect(() => {
    if (!order || order.status !== "pending") return;
    const t = setInterval(async () => {
      try {
        const o = await api<OrderView>(`/api/billing/orders/${order.id}`);
        if (o.status === order.status) return;
        setOrder(o.status === "pending" ? o : null);
        const s = await load();
        if (o.status === "paid" && s.access.until) setPaidNote(`Đã gia hạn đến ${vnDate(s.access.until)}`);
      } catch {
        /* a missed poll is retried in 5 s */
      }
    }, 5000);
    return () => clearInterval(t);
  }, [order, load]);

  const act = async (key: string, run: () => Promise<void>) => {
    setBusy(key);
    setError(undefined);
    setPaidNote(undefined);
    try {
      await run();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi, vui lòng thử lại");
    } finally {
      setBusy(null);
    }
  };
  const buy = (plan: string) => act(plan, async () => setOrder(await api<OrderView>("/api/billing/orders", jsonInit("POST", { plan }))));
  const trial = () =>
    act("trial", async () => {
      await api("/api/billing/trial", { method: "POST" });
      await load();
    });

  if (!status) return error ? <ErrorText>{error}</ErrorText> : <Spinner />;
  const a = status.access;
  const label = accessLabel({ kind: a.kind, until: a.until ? new Date(a.until) : null });
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className={`rounded-xl px-3 py-2 font-semibold ${a.allowed ? "bg-ok-soft text-ok" : "bg-card-2"}`}>{label}</p>
      {paidNote && <p className="font-semibold text-ok">{paidNote}</p>}

      {a.kind !== "admin" && (
        <div className="flex flex-col gap-2">
          {status.bankConfigured ? (
            <p className="text-muted">Dùng mẫu dựng trong Claude Code. Gói mới cộng nối tiếp sau ngày hết hạn hiện tại.</p>
          ) : (
            <p className="rounded-xl bg-card-2 px-3 py-2 text-muted">Chưa cấu hình thanh toán.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {status.bankConfigured &&
              status.plans.map((p) => (
                <Button key={p.code} variant="secondary" busy={busy === p.code} onClick={() => buy(p.code)}>
                  {p.name} · {vnd(p.priceVnd)}
                </Button>
              ))}
            {/* The trial needs no bank details. */}
            {!a.trialUsed && (
              <Button busy={busy === "trial"} onClick={trial}>
                Dùng thử {TRIAL_DAYS} ngày
              </Button>
            )}
          </div>
        </div>
      )}
      <ErrorText>{error}</ErrorText>

      {order && order.status === "pending" && <Qr order={order} />}

      {status.history.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">Lịch sử thanh toán</h3>
          <ul className="flex flex-col gap-1 text-muted">
            {status.history.map((h, i) => (
              <li key={i}>
                {vnDate(h.date)} · {h.plan} · {vnd(h.amountVnd)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
