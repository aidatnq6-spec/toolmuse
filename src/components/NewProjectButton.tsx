"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { Button, api, jsonInit } from "@/components/ui";

export function NewProjectButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      busy={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { id } = await api<{ id: string }>("/api/projects", jsonInit("POST", {}));
          router.push(`/du-an/${id}`);
        } catch {
          setBusy(false);
        }
      }}
    >
      <Icon name="plus" />
      Dự án trống
    </Button>
  );
}
