"use client";
import { useCallback, useEffect, useState } from "react";
import { Button, ErrorText, Spinner, api, inputClass, jsonInit } from "@/components/ui";
import type { AdminOverview } from "@/lib/billing/admin";

/** The overview as it arrives over JSON: dates are strings. */
type Wire<T> = T extends Date ? string : T extends (infer U)[] ? Wire<U>[] : T extends object ? { [K in keyof T]: Wire<T[K]> } : T;
type Overview = Wire<AdminOverview>;
type Pay = Overview["payments"][number];

const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;
const when = (s: string | null) => (s ? new Date(s).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "—");
const PAY_STATUS: Record<string, string> = { matched: "Đã khớp", review: "Cần xem", refunded: "Đã hoàn", ignored: "Bỏ qua" };
const ORDER_STATUS: Record<string, string> = { pending: "Chờ trả", paid: "Đã trả", cancelled: "Đã huỷ" };

function PlanRow({ plan, onSaved }: { plan: Overview["plans"][number]; onSaved: () => Promise<void> }) {
  const [price, setPrice] = useState(String(plan.priceVnd));
  const [days, setDays] = useState(String(plan.days));
  const [enabled, setEnabled] = useState(plan.enabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/admin/billing/plans/${plan.code}`, jsonInit("PATCH", { priceVnd: Number(price), days: Number(days), enabled }));
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="w-20 font-semibold">{plan.name}</span>
      <label className="flex items-center gap-1 text-sm">
        Giá <input className={`${inputClass} w-28`} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      <label className="flex items-center gap-1 text-sm">
        Ngày <input className={`${inputClass} w-20`} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
      </label>
      <label className="flex items-center gap-1 text-sm">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Đang bán
      </label>
      <Button variant="secondary" busy={busy} onClick={save}>
        Lưu
      </Button>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

function ReviewRow({ p, plans, onDone }: { p: Pay; plans: Overview["plans"]; onDone: () => Promise<void> }) {
  const [email, setEmail] = useState(p.order?.user.email ?? "");
  const [plan, setPlan] = useState(plans[0]?.code ?? "");
  const [days, setDays] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const act = async (what: string, body: object) => {
    setBusy(what);
    setError(undefined);
    try {
      await api(`/api/admin/billing/payments/${p.id}`, jsonInit("POST", body));
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xử lý được");
    } finally {
      setBusy(null);
    }
  };
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap gap-x-4 text-sm">
        <strong>{vnd(p.amountVnd)}</strong>
        <span>{when(p.txAt)}</span>
        <span className="text-muted">{p.reason}</span>
      </div>
      <p className="break-all text-sm text-muted">Nội dung: {p.content || "(trống)"}</p>
      {p.order && p.orderId && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            Đơn <span className="font-mono">{p.order.code}</span> của {p.order.user.email} ({ORDER_STATUS[p.order.status] ?? p.order.status})
          </span>
          {p.order.status !== "paid" && (
            <Button busy={busy === "order"} onClick={() => act("order", { kind: "assign", email: p.order!.user.email, orderId: p.orderId })}>
              Gán vào đơn này
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${inputClass} min-w-56 flex-1`} placeholder="Email khách" value={email} onChange={(e) => setEmail(e.target.value)} />
        <select className={inputClass} value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Gói">
          {plans.map((pl) => (
            <option key={pl.code} value={pl.code}>
              {pl.name}
            </option>
          ))}
        </select>
        <input className={`${inputClass} w-24`} inputMode="numeric" placeholder="hoặc số ngày" aria-label="Số ngày" value={days} onChange={(e) => setDays(e.target.value)} />
        <Button
          busy={busy === "assign"}
          disabled={!email.trim()}
          onClick={() => act("assign", days.trim() ? { kind: "assign", email, days: Number(days) } : { kind: "assign", email, planCode: plan })}
        >
          Cộng ngày
        </Button>
        <Button variant="secondary" busy={busy === "refunded"} onClick={() => act("refunded", { kind: "refunded" })}>
          Đã hoàn tiền
        </Button>
        <Button variant="ghost" busy={busy === "ignored"} onClick={() => act("ignored", { kind: "ignored" })}>
          Bỏ qua
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

function Gift({ onDone }: { onDone: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [days, setDays] = useState("30");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const send = async () => {
    setBusy(true);
    setError(undefined);
    setNote(undefined);
    try {
      await api("/api/admin/billing/gifts", jsonInit("POST", { email, days: Number(days) }));
      setNote(`Đã tặng ${days} ngày cho ${email.trim()}.`);
      setEmail("");
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tặng được");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${inputClass} min-w-56 flex-1`} placeholder="Email khách" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={`${inputClass} w-20`} inputMode="numeric" aria-label="Số ngày" value={days} onChange={(e) => setDays(e.target.value)} />
        <Button busy={busy} disabled={!email.trim()} onClick={send}>
          Tặng ngày
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
      {note && <p className="text-sm text-ok">{note}</p>}
    </div>
  );
}

/** The owner's billing desk: prices, payments a human must settle, free days, recent orders and payments. */
export function BillingAdmin() {
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState<string>();
  const load = useCallback(async () => setData(await api<Overview>("/api/admin/billing")), []);
  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Không đọc được dữ liệu"));
  }, [load]);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <Spinner />;
  return (
    <div className="flex flex-col gap-4">
      <section className="panel flex flex-col gap-3 p-5">
        <h2 className="font-bold">Gói</h2>
        <ul className="flex flex-col gap-2">
          {data.plans.map((p) => (
            <PlanRow key={p.code} plan={p} onSaved={load} />
          ))}
        </ul>
      </section>

      <section className="panel flex flex-col gap-3 p-5">
        <h2 className="font-bold">Cần xem tay ({data.review.length})</h2>
        {data.review.length ? (
          <ul className="flex flex-col gap-2">
            {data.review.map((p) => (
              <ReviewRow key={p.id} p={p} plans={data.plans} onDone={load} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Không có giao dịch nào cần xem.</p>
        )}
      </section>

      <section className="panel flex flex-col gap-3 p-5">
        <h2 className="font-bold">Tặng ngày</h2>
        <Gift onDone={load} />
      </section>

      <section className="panel flex flex-col gap-3 overflow-x-auto p-5">
        <h2 className="font-bold">Đơn gần đây</h2>
        <table className="text-left text-sm">
          <thead className="text-muted">
            <tr>
              <th className="pr-3">Mã</th>
              <th className="pr-3">Email</th>
              <th className="pr-3">Gói</th>
              <th className="pr-3">Số tiền</th>
              <th className="pr-3">Trạng thái</th>
              <th>Tạo lúc</th>
            </tr>
          </thead>
          <tbody>
            {data.orders.map((o) => (
              <tr key={o.id}>
                <td className="pr-3 font-mono">{o.code}</td>
                <td className="pr-3">{o.user.email}</td>
                <td className="pr-3">{o.plan.name}</td>
                <td className="pr-3">{vnd(o.amountVnd)}</td>
                <td className="pr-3">{ORDER_STATUS[o.status] ?? o.status}</td>
                <td>{when(o.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2 className="mt-3 font-bold">Giao dịch gần đây</h2>
        <table className="text-left text-sm">
          <thead className="text-muted">
            <tr>
              <th className="pr-3">Lúc</th>
              <th className="pr-3">Số tiền</th>
              <th className="pr-3">Nội dung</th>
              <th className="pr-3">Đơn</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {data.payments.map((p) => (
              <tr key={p.id}>
                <td className="pr-3">{when(p.txAt)}</td>
                <td className="pr-3">{vnd(p.amountVnd)}</td>
                <td className="max-w-64 truncate pr-3">{p.content}</td>
                <td className="pr-3 font-mono">{p.order?.code ?? "—"}</td>
                <td>{PAY_STATUS[p.status] ?? p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
