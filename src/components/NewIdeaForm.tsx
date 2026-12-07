"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { Button, ErrorText, api, inputClass, jsonInit } from "@/components/ui";
import { TemplateBuildForm } from "@/components/build/TemplateBuildForm";
import type { KitDTO } from "@/lib/brand/view";
import { SOURCES, SOURCE_PARAM, sourceFromParam, sourceHref, type Source } from "@/lib/project/sources";

const ICON: Record<Source, IconName> = { idea: "bulb", article: "doc", reference: "video", template: "grid", blank: "plus" };
const isLink = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());

/**
 * "Tạo Video": pick a source card, fill in the form below it. From an idea, an article or someone
 * else's video Muse makes the project and starts writing the script; "Tự làm từ đầu" makes an empty one.
 */
export function NewIdeaForm({ sceneSeconds, offline }: { sceneSeconds: number; offline: boolean }) {
  const router = useRouter();
  // The chosen card lives in the URL (?nguon=...), so a link can open any of them.
  const source = sourceFromParam(useSearchParams().get(SOURCE_PARAM));
  const [idea, setIdea] = useState("");
  const [article, setArticle] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sceneCount, setSceneCount] = useState(4);
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9">("9:16");
  const [dialogue, setDialogue] = useState(false);
  const [kits, setKits] = useState<KitDTO[]>([]);
  const [kitId, setKitId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const ready = source === "article" ? !!article.trim() : !!idea.trim() && (source === "idea" || !!file || !!link.trim());

  useEffect(() => {
    setError(undefined);
    // An article without narration would lose its content.
    if (source === "article") setDialogue(true);
  }, [source]);

  useEffect(() => {
    // Optional: without the list the server applies the user's default kit.
    api<{ kits: KitDTO[] }>("/api/brand/kits")
      .then(({ kits }) => {
        setKits(kits);
        setKitId(kits.find((k) => k.isDefault)?.id ?? "");
      })
      .catch(() => {});
  }, []);

  // Nothing is sent when there are no kits, so the server's default applies; "" means "no kit".
  const kitField = kits.length > 0 ? { brandKitId: kitId || null } : {};
  const kitSelect =
    kits.length > 0 ? (
      <label className="flex items-center gap-2 text-sm">
        Thương hiệu
        <select className={inputClass} value={kitId} onChange={(e) => setKitId(e.target.value)}>
          {kits.map((k) => (
            <option key={k.id} value={k.id}>
              {k.isDefault ? `★ Mặc định · ${k.name}` : k.name}
            </option>
          ))}
          <option value="">Không dùng thương hiệu</option>
        </select>
      </label>
    ) : (
      <p className="text-xs text-muted">Chưa có thương hiệu — Muse dùng kiểu mặc định</p>
    );

  const pick = (s: Source) => router.replace(sourceHref(s), { scroll: false });

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const data = {
        idea,
        sceneCount,
        aspectRatio,
        dialogue,
        ...kitField,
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

  const createBlank = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const { id } = await api<{ id: string }>("/api/projects", jsonInit("POST", kitField));
      router.push(`/du-an/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được dự án");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Tạo video từ" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {SOURCES.map((s) => {
          const on = s.source === source;
          return (
            <button
              key={s.source}
              type="button"
              aria-pressed={on}
              onClick={() => pick(s.source)}
              className={`flex min-h-32 flex-col items-start gap-1.5 rounded-[14px] border-2 bg-card p-4 text-left transition ${
                on ? "border-accent shadow-[0_4px_14px_rgba(29,40,112,0.12)]" : "border-transparent hover:border-border"
              }`}
            >
              <Icon name={ICON[s.source]} className="size-6.5" />
              <span className="text-[15px] font-bold">{s.label}</span>
              <span className="text-[13px] leading-snug text-muted">{s.hint}</span>
            </button>
          );
        })}
      </div>

      <div className="panel p-5">
      {source === "blank" ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-[1_1_320px] text-sm leading-relaxed">
            Muse tạo một dự án trống và mở Studio. Bạn tự tải ảnh nhân vật, sản phẩm, logo, nhạc, rồi tự viết hoặc nhờ Muse viết từng cảnh.
          </p>
          {kitSelect}
          <Button busy={busy} onClick={createBlank}>
            Tạo dự án trống
          </Button>
        </div>
      ) : source === "template" ? (
        <TemplateBuildForm />
      ) : (
      <>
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
        {kitSelect}
        <Button className="ml-auto" busy={busy} disabled={!ready} onClick={submit}>
          Tạo video
        </Button>
      </div>
      </>
      )}
      <ErrorText>{error}</ErrorText>
      </div>
    </div>
  );
}
