"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, ErrorText, Field, api, inputClass, jsonInit } from "@/components/ui";
import type { FontDTO, KitDTO } from "@/lib/brand/view";

export type BundledOption = { id: string; family: string };

const HEX = /^#[0-9a-f]{6}$/i;
const UPLOAD_NEW = "__upload__";

/** CSS family for a bundled font loaded by BrandSettings' @font-face rules. */
export const bundledCss = (id: string) => `muse-brand-${id}`;

export const fontLabel = (ref: string, bundled: BundledOption[], uploaded: FontDTO[]) => {
  const [kind, id] = [ref.slice(0, ref.indexOf(":")), ref.slice(ref.indexOf(":") + 1)];
  const f = kind === "bundled" ? bundled.find((b) => b.id === id) : uploaded.find((u) => u.id === id);
  return f ? f.family : "Font không rõ";
};

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={HEX.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-border bg-card p-1"
        />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={7}
          spellCheck={false}
          aria-invalid={!HEX.test(value)}
          className={`${inputClass} w-28 font-mono ${HEX.test(value) ? "" : "border-danger"}`}
        />
      </div>
    </Field>
  );
}

export function KitForm({
  kit,
  bundled,
  uploaded,
  onFontUploaded,
  onSaved,
  onChanged,
  onCancel,
}: {
  kit: KitDTO | null;
  bundled: BundledOption[];
  uploaded: FontDTO[];
  onFontUploaded: (f: FontDTO) => void;
  onSaved: () => Promise<void> | void;
  /** The kit list changed but the form stays open (a new kit was created, its logo not yet). */
  onChanged: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(kit?.name ?? "");
  const [primary, setPrimary] = useState(kit?.primary ?? "#1E3A8A");
  const [accent, setAccent] = useState(kit?.accent ?? "#F59E0B");
  const [text, setText] = useState(kit?.text ?? "#FFFFFF");
  const [headingFont, setHeadingFont] = useState(kit?.headingFont ?? "bundled:be-vietnam-pro");
  const [bodyFont, setBodyFont] = useState(kit?.bodyFont ?? "bundled:be-vietnam-pro");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdId, setCreatedId] = useState<string | null>(null);
  const fontInput = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<"heading" | "body">("heading");

  const colorsOk = HEX.test(primary) && HEX.test(accent) && HEX.test(text);
  const blobUrl = useMemo(() => (logoFile ? URL.createObjectURL(logoFile) : null), [logoFile]);
  useEffect(() => () => (blobUrl ? URL.revokeObjectURL(blobUrl) : undefined), [blobUrl]);
  const logoPreview = blobUrl ?? (removeLogo ? null : (kit?.logoUrl ?? null));

  function onFontSelect(which: "heading" | "body", v: string) {
    if (v !== UPLOAD_NEW) return which === "heading" ? setHeadingFont(v) : setBodyFont(v);
    uploadFor.current = which;
    fontInput.current?.click();
  }

  async function uploadFont(file: File) {
    setError("");
    const fd = new FormData();
    fd.append("file", file);
    try {
      const f = await api<FontDTO>("/api/brand/fonts", { method: "POST", body: fd });
      onFontUploaded(f);
      (uploadFor.current === "heading" ? setHeadingFont : setBodyFont)(`upload:${f.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được font");
    }
  }

  async function save() {
    if (!name.trim()) return setError("Nhập tên thương hiệu");
    if (!colorsOk) return setError("Mã màu không hợp lệ");
    setBusy(true);
    setError("");
    try {
      const body = { name: name.trim(), primary, accent, text, headingFont, bodyFont };
      let id = kit?.id ?? createdId;
      if (id) await api(`/api/brand/kits/${id}`, jsonInit("PATCH", body));
      else {
        id = (await api<{ id: string }>("/api/brand/kits", jsonInit("POST", body))).id;
        // Remember it so a retry after a failed logo edits this kit instead of creating a second one.
        setCreatedId(id);
        await onChanged();
      }
      if (logoFile) {
        const fd = new FormData();
        fd.append("file", logoFile);
        try {
          await api(`/api/brand/kits/${id}/logo`, { method: "POST", body: fd });
        } catch (e) {
          throw new Error(`Đã lưu thương hiệu nhưng chưa tải được logo: ${e instanceof Error ? e.message : "lỗi không rõ"}`);
        }
      } else if (removeLogo && kit?.logoUrl) {
        await api(`/api/brand/kits/${id}/logo`, { method: "DELETE" });
      }
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được thương hiệu");
    } finally {
      setBusy(false);
    }
  }

  const headingCss = headingFont.startsWith("bundled:") ? `"${bundledCss(headingFont.slice(8))}", sans-serif` : `"${bundledCss("be-vietnam-pro")}", sans-serif`;
  const headingNote = headingFont.startsWith("upload:") ? "Font tải lên sẽ hiện đúng trong video; ở đây xem tạm bằng font mặc định." : null;

  const FontSelect = ({ which, value }: { which: "heading" | "body"; value: string }) => (
    <select value={value} onChange={(e) => onFontSelect(which, e.target.value)} className={inputClass}>
      <optgroup label="Font có sẵn">
        {bundled.map((b) => (
          <option key={b.id} value={`bundled:${b.id}`}>
            {b.family}
          </option>
        ))}
      </optgroup>
      {uploaded.length > 0 && (
        <optgroup label="Font của bạn">
          {uploaded.map((u) => (
            <option key={u.id} value={`upload:${u.id}`}>
              {u.family}
            </option>
          ))}
        </optgroup>
      )}
      <option value={UPLOAD_NEW}>Tải font riêng…</option>
    </select>
  );

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card-2 p-4">
      <h3 className="font-semibold">{kit ? "Sửa thương hiệu" : "Thêm thương hiệu"}</h3>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Tên thương hiệu">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={inputClass} />
        </Field>
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Logo</span>
          <div className="flex items-center gap-3">
            {logoPreview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoPreview} alt="Logo" className="h-10 max-w-24 rounded border border-border bg-white object-contain p-1" />
            )}
            <label className="cursor-pointer rounded-lg border border-border px-3 py-2 hover:border-accent">
              {logoPreview ? "Đổi logo" : "Tải logo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  setLogoFile(e.target.files?.[0] ?? null);
                  setRemoveLogo(false);
                  e.target.value = "";
                }}
              />
            </label>
            {logoPreview && (
              <button
                type="button"
                className="text-xs text-danger hover:underline"
                onClick={() => {
                  setLogoFile(null);
                  setRemoveLogo(true);
                }}
              >
                Bỏ logo
              </button>
            )}
          </div>
        </div>
        <ColorField label="Màu chính" value={primary} onChange={setPrimary} />
        <ColorField label="Màu nhấn" value={accent} onChange={setAccent} />
        <ColorField label="Màu chữ" value={text} onChange={setText} />
        <span />
        <Field label="Font tiêu đề">
          <FontSelect which="heading" value={headingFont} />
        </Field>
        <Field label="Font nội dung">
          <FontSelect which="body" value={bodyFont} />
        </Field>
      </div>
      <input
        ref={fontInput}
        type="file"
        accept=".ttf,.otf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void uploadFont(f);
        }}
      />

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-center rounded-lg px-4 py-6" style={{ background: HEX.test(primary) ? primary : "#1E3A8A" }}>
          <span style={{ fontFamily: headingCss, fontWeight: 700, fontSize: 28, color: HEX.test(accent) ? accent : "#F59E0B" }}>Giảm giá 50% hôm nay</span>
        </div>
        {headingNote && <p className="text-xs text-muted">{headingNote}</p>}
      </div>

      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button onClick={save} busy={busy}>
          Lưu
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Hủy
        </Button>
      </div>
    </div>
  );
}
