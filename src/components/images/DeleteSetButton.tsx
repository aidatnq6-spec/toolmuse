"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { ErrorText, api } from "@/components/ui";

/** "Xóa" on an image set card. */
export function DeleteSetButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function remove() {
    if (!confirm("Xóa bộ ảnh này?")) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/image-sets/${id}`, { method: "DELETE" });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={remove}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card-2 px-3.5 text-sm font-semibold text-danger hover:border-danger disabled:opacity-40"
      >
        <Icon name="trash" />
        {busy ? "Đang xóa…" : "Xóa"}
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
