"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText, api, inputClass, jsonInit } from "@/components/ui";

/** "Tạo từ ý tưởng": one sentence in, Muse makes the project and starts writing the script. */
export function NewIdeaForm() {
  const router = useRouter();
  const [idea, setIdea] = useState("");
  const [sceneCount, setSceneCount] = useState(4);
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9">("9:16");
  const [dialogue, setDialogue] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const { id } = await api<{ id: string }>("/api/projects/from-idea", jsonInit("POST", { idea, sceneCount, aspectRatio, dialogue }));
      router.push(`/du-an/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được dự án");
      setBusy(false);
    }
  };

  return (
    <div className="mb-6 rounded-xl border border-border bg-card p-4">
      <h2 className="mb-2 font-semibold">Tạo từ ý tưởng</h2>
      <textarea
        className={`${inputClass} w-full`}
        rows={3}
        maxLength={2000}
        value={idea}
        placeholder="Ví dụ: cô gái 20 tuổi dắt con mèo đi dạo trên bãi biển"
        onChange={(e) => setIdea(e.target.value)}
      />
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Số cảnh
          <select className={inputClass} value={sceneCount} onChange={(e) => setSceneCount(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Khung hình
          <select className={inputClass} value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as "9:16" | "16:9")}>
            <option value="9:16">Dọc 9:16</option>
            <option value="16:9">Ngang 16:9</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={dialogue} onChange={(e) => setDialogue(e.target.checked)} className="accent-yellow-400" />
          Có lời thoại
        </label>
        <Button busy={busy} disabled={!idea.trim()} onClick={submit}>
          Tạo từ ý tưởng
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
