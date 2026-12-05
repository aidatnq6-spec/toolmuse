"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText, Segmented, api, inputClass, jsonInit } from "@/components/ui";

type Source = "idea" | "article" | "reference";
const SOURCES = [["idea", "Ý tưởng"], ["article", "Bài viết"], ["reference", "Video mẫu"]] as const;
const isLink = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());

/** "Tạo video": from an idea, an article or someone else's video. Muse makes the project and starts writing the script. */
export function NewIdeaForm({ sceneSeconds, offline }: { sceneSeconds: number; offline: boolean }) {
  const router = useRouter();
  const [source, setSource] = useState<Source>("idea");
  const [idea, setIdea] = useState("");
  const [article, setArticle] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sceneCount, setSceneCount] = useState(4);
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9">("9:16");
  const [dialogue, setDialogue] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const ready = source === "article" ? !!article.trim() : !!idea.trim() && (source === "idea" || !!file || !!link.trim());

  const pick = (s: Source) => {
    setSource(s);
    setError(undefined);
    // An article without narration would lose its content.
    if (s === "article") setDialogue(true);
  };

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const data = {
        idea,
        sceneCount,
        aspectRatio,
        dialogue,
        ...(source === "article" ? (isLink(article) ? { articleUrl: article } : { article }) : {}),
        ...(source === "reference" && !file ? { referenceUrl: link } : {}),
      };
      let init = jsonInit("POST", data);
      if (source === "reference" && file) {
        const body = new FormData();
        body.set("data", JSON.stringify(data));
        body.set("video", file);
        init = { method: "POST", body };
      }
      const { id } = await api<{ id: string }>("/api/projects/from-idea", init);
      router.push(`/du-an/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được dự án");
      setBusy(false);
    }
  };

  return (
    <div className="panel p-5">
      <h2 className="mb-3 text-base font-bold">Tạo video từ</h2>
      <div className="mb-2 max-w-md">
        <Segmented value={source} options={SOURCES} onChange={pick} />
      </div>

      {source === "article" && (
        <textarea
          className={`${inputClass} mb-2 w-full`}
          rows={5}
          maxLength={20000}
          value={article}
          aria-label="Bài viết"
          placeholder="Dán link bài viết, hoặc dán toàn bộ nội dung bài"
          onChange={(e) => setArticle(e.target.value)}
        />
      )}
      {source === "reference" && (
        <div className="mb-2 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input
              className={`${inputClass} min-w-0 flex-1`}
              value={link}
              disabled={!!file}
              aria-label="Link YouTube"
              placeholder="Link YouTube của video mẫu"
              onChange={(e) => setLink(e.target.value)}
            />
            <span className="text-muted">hoặc</span>
            <label className="cursor-pointer rounded-lg border border-border px-3 py-2 font-medium focus-within:border-accent hover:border-accent hover:text-accent">
              Tải file lên
              <input
                type="file"
                accept="video/mp4,video/quicktime"
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) setFile(picked);
                  e.target.value = ""; // so the same file can be picked again after removing it
                }}
              />
            </label>
            {file && (
              <span className="flex min-w-0 items-center gap-1 text-xs text-muted">
                <span className="max-w-48 truncate">{file.name}</span>
                <button type="button" aria-label="Bỏ file" className="px-1 hover:text-accent" onClick={() => setFile(null)}>
                  ✕
                </button>
              </span>
            )}
          </div>
          <p className="text-xs text-muted">
            Muse học cách mở đầu, bố cục và nhịp của video mẫu, không chép nội dung. Video TikTok, Facebook: tải file về máy rồi chọn ở đây. Nên dùng video dưới 3 phút.
          </p>
          {offline && <p className="text-xs text-accent">Máy đang ở chế độ thử (offline) nên chưa phân tích được video mẫu.</p>}
        </div>
      )}
      <textarea
        className={`${inputClass} w-full`}
        rows={source === "idea" ? 3 : 2}
        maxLength={2000}
        value={idea}
        aria-label="Ý tưởng"
        placeholder={
          source === "idea"
            ? "Ví dụ: cô gái 20 tuổi dắt con mèo đi dạo trên bãi biển"
            : source === "article"
              ? "Muốn nhấn vào điều gì? (không bắt buộc)"
              : "Video của bạn nói về chủ đề gì?"
        }
        onChange={(e) => setIdea(e.target.value)}
      />

      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Độ dài
          <select className={inputClass} value={sceneCount} onChange={(e) => setSceneCount(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n * sceneSeconds} giây · {n} ảnh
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
          <input type="checkbox" checked={dialogue} onChange={(e) => setDialogue(e.target.checked)} className="accent-accent" />
          Có lời thoại
        </label>
        <Button className="ml-auto" busy={busy} disabled={!ready} onClick={submit}>
          Tạo video
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
