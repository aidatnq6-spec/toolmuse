"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { Button, ErrorText, Segmented, api, inputClass } from "@/components/ui";
import { POSITION_LABEL, PURPOSES, PURPOSE_LIST, type ImageAspect, type Purpose, type TextPosition } from "@/lib/images/purposes";

const ICON: Record<Purpose, IconName> = { post: "image", ad: "bulb", thumbnail: "video" };
const POSITIONS = (Object.keys(POSITION_LABEL) as TextPosition[]).map((p) => [p, POSITION_LABEL[p]] as const);
type Kind = "product" | "character" | "logo";
const UPLOADS: { kind: Kind; label: string; max: number; accept: string }[] = [
  { kind: "product", label: "Ảnh sản phẩm", max: 4, accept: "image/jpeg,image/png,image/webp" },
  { kind: "character", label: "Ảnh nhân vật", max: 2, accept: "image/jpeg,image/png,image/webp" },
  { kind: "logo", label: "Logo (PNG)", max: 1, accept: "image/png" },
];

type KitChoice = { id: string; name: string; isDefault: boolean; logoUrl: string | null };

/** "Tạo Ảnh": pick what the images are for, describe them, add photos; Muse makes 3–5 different images. */
export function NewImageForm() {
  const router = useRouter();
  const [purpose, setPurpose] = useState<Purpose>("post");
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState<ImageAspect>(PURPOSES.post.aspects[0]);
  const [count, setCount] = useState(4);
  const [withText, setWithText] = useState(PURPOSES.post.text);
  const [position, setPosition] = useState<TextPosition>(PURPOSES.post.position);
  const [files, setFiles] = useState<Record<Kind, File[]>>({ product: [], character: [], logo: [] });
  const [kits, setKits] = useState<KitChoice[]>([]);
  const [kitId, setKitId] = useState<string>(""); // "" = no kit
  const [useLogo, setUseLogo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api<{ kits: KitChoice[] }>("/api/brand/kits")
      .then(({ kits: list }) => {
        setKits(list);
        setKitId(list.find((k) => k.isDefault)?.id ?? "");
      })
      .catch(() => {}); // the kit is optional; the form works without it
  }, []);

  const kitHasLogo = Boolean(kits.find((k) => k.id === kitId)?.logoUrl);
  const showUseLogo = files.logo.length > 0 || kitHasLogo;

  const pick = (p: Purpose) => {
    setPurpose(p);
    setAspect(PURPOSES[p].aspects[0]);
    setWithText(PURPOSES[p].text);
    setPosition(PURPOSES[p].position);
  };

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const body = new FormData();
      body.set("data", JSON.stringify({ purpose, prompt, aspectRatio: aspect, count, withText, textPosition: position, brandKitId: kitId || null, useLogo }));
      for (const u of UPLOADS) for (const f of files[u.kind]) body.append(u.kind, f);
      const { id } = await api<{ id: string }>("/api/image-sets", { method: "POST", body });
      router.push(`/anh/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được ảnh");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Ảnh để làm gì" className="grid gap-3 sm:grid-cols-3">
        {PURPOSE_LIST.map((p) => {
          const on = p === purpose;
          return (
            <button
              key={p}
              type="button"
              aria-pressed={on}
              onClick={() => pick(p)}
              className={`flex min-h-28 flex-col items-start gap-1.5 rounded-[14px] border-2 bg-card p-4 text-left transition ${
                on ? "border-accent shadow-[0_4px_14px_rgba(29,40,112,0.12)]" : "border-transparent hover:border-border"
              }`}
            >
              <Icon name={ICON[p]} className="size-6.5" />
              <span className="text-[15px] font-bold">{PURPOSES[p].label}</span>
              <span className="text-[13px] leading-snug text-muted">{PURPOSES[p].hint}</span>
            </button>
          );
        })}
      </div>

      <div className="panel flex flex-col gap-4 p-5">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Mô tả</span>
          <textarea
            className={`${inputClass} w-full`}
            rows={3}
            maxLength={1000}
            value={prompt}
            placeholder="Ví dụ: máy lọc nước Kangaroo cho gia đình, cảm giác sạch và an toàn"
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Khổ</span>
            <Segmented value={aspect} options={PURPOSES[purpose].aspects.map((a) => [a, a] as const)} onChange={setAspect} />
          </div>
          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Số ảnh</span>
            <Segmented value={count} options={[[3, "3"], [4, "4"], [5, "5"]] as const} onChange={setCount} />
          </div>
          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Chữ trên ảnh</span>
            <Segmented value={withText} options={[[false, "Tắt"], [true, "Bật"]] as const} onChange={setWithText} />
          </div>
          {withText && (
            <div className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">Vị trí chữ</span>
              <Segmented value={position} options={POSITIONS} onChange={setPosition} />
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {UPLOADS.map((u) => (
            <div key={u.kind} className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">
                {u.label} <span className="font-normal text-muted">({files[u.kind].length}/{u.max})</span>
              </span>
              <ul className="flex flex-wrap gap-1.5">
                {files[u.kind].map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-1 rounded-md bg-card-2 px-2 py-1 text-xs">
                    <span className="max-w-32 truncate">{f.name}</span>
                    <button
                      type="button"
                      aria-label={`Bỏ ${f.name}`}
                      className="text-muted hover:text-danger"
                      onClick={() => setFiles((all) => ({ ...all, [u.kind]: all[u.kind].filter((_, j) => j !== i) }))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              {files[u.kind].length < u.max && (
                <label className="w-fit cursor-pointer rounded-lg border border-border px-3 py-2 font-medium focus-within:border-accent hover:border-accent hover:text-accent">
                  + Thêm
                  <input
                    type="file"
                    accept={u.accept}
                    multiple={u.max > 1}
                    className="sr-only"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files ?? []);
                      setFiles((all) => ({ ...all, [u.kind]: [...all[u.kind], ...picked].slice(0, u.max) }));
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>
          ))}
        </div>

        {(kits.length > 0 || showUseLogo) && (
          <div className="flex flex-wrap items-end gap-4 text-sm">
            {kits.length > 0 && (
              <label className="flex flex-col gap-1.5">
                <span className="font-medium">Thương hiệu</span>
                <select className={inputClass} value={kitId} onChange={(e) => setKitId(e.target.value)}>
                  <option value="">Không dùng thương hiệu</option>
                  {kits.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {showUseLogo && (
              <label className="flex items-center gap-2 pb-2">
                <input type="checkbox" checked={useLogo} onChange={(e) => setUseLogo(e.target.checked)} />
                <span>Gắn logo</span>
              </label>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <ErrorText>{error}</ErrorText>
          <Button busy={busy} disabled={prompt.trim().length < 3} onClick={submit}>
            Tạo ảnh
          </Button>
        </div>
      </div>
    </div>
  );
}
