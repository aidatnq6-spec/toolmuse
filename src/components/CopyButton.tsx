"use client";
import { useState } from "react";
import { Button } from "@/components/ui";

export function CopyButton({ text, label = "Sao chép caption" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Đã sao chép" : label}
    </Button>
  );
}
