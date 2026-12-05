import Link from "next/link";
import { vnd } from "@/lib/billing/labels";
import { TRIAL_DAYS } from "@/lib/billing/trial";

/** Shown where a feature needs a subscription: the 1-month price (read on the server) and a link to Cài đặt › Thuê bao. */
export function SubscribeCard({ priceVnd, expired = false }: { priceVnd: number; expired?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-card-2 px-3 py-2 text-sm">
      <p className="mr-auto">
        {expired ? (
          <span className="font-semibold">Thuê bao Muse đã hết hạn.</span>
        ) : (
          <>
            Dùng mẫu dựng trong Claude Code: <span className="font-semibold">{vnd(priceVnd)}/tháng</span>, dùng thử {TRIAL_DAYS} ngày.
          </>
        )}
      </p>
      <Link href="/cai-dat#thue-bao" className="font-semibold text-accent underline">
        {expired ? "Gia hạn" : "Xem gói"}
      </Link>
    </div>
  );
}
