"use client";
import { useState } from "react";
import { Button, Card, ErrorText, Field, api, inputClass, jsonInit } from "@/components/ui";
import type { StepProps } from "@/components/wizard/Wizard";
import templates from "../../../config/templates.json";

const VISUAL_STYLES = ["Vlog thực tế", "Studio", "Ngoài trời", "Cinematic"];
const MOODS = ["Vui tươi năng lượng", "Nhẹ nhàng", "Chuyên gia"];

const DEFAULTS = {
  templateId: "review",
  faceMode: "lo_mat",
  visualStyle: "Vlog thực tế",
  mood: "Vui tươi năng lượng",
  idea: "",
  productName: "",
  dialogue: true,
  region: "nam",
  voice: "nu",
  speechRate: 1,
  speechMode: "tu_nhien",
  verbatimScript: "",
  sceneCount: 4,
};

function Choice<T extends string | number | boolean>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <button
          type="button"
          key={String(v)}
          onClick={() => onChange(v)}
          className={`rounded-lg border px-3 py-1.5 text-sm ${v === value ? "border-accent bg-accent text-accent-fg" : "border-border bg-card"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function StepConfig({ data, refresh, next }: StepProps) {
  const [c, setC] = useState({ ...DEFAULTS, ...data.project.config });
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof c>(k: K, v: (typeof c)[K]) => setC((p) => ({ ...p, [k]: v }));

  async function save() {
    setSaving(true);
    setError(undefined);
    try {
      const body = { ...c, verbatimScript: c.speechMode === "nguyen_van" ? c.verbatimScript : undefined };
      await api(`/api/projects/${data.project.id}/config`, jsonInit("PUT", body));
      await refresh();
      next();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="flex flex-col gap-5">
      <Field label="Mẫu kịch bản">
        <Choice value={c.templateId} options={templates.map((t) => [t.id, t.name] as [string, string])} onChange={(v) => set("templateId", v)} />
      </Field>
      <Field label="Nhân vật">
        <Choice value={c.faceMode} options={[["lo_mat", "Lộ mặt"], ["pov", "POV (không lộ mặt)"]]} onChange={(v) => set("faceMode", v)} />
      </Field>
      <Field label="Phong cách hình ảnh">
        <Choice value={c.visualStyle} options={VISUAL_STYLES.map((s) => [s, s] as [string, string])} onChange={(v) => set("visualStyle", v)} />
      </Field>
      <Field label="Biểu cảm, thần thái">
        <Choice value={c.mood} options={MOODS.map((s) => [s, s] as [string, string])} onChange={(v) => set("mood", v)} />
      </Field>
      <Field label="Tên sản phẩm" hint="Dán tên sản phẩm từ shop">
        <input className={inputClass} value={c.productName} onChange={(e) => set("productName", e.target.value)} />
      </Field>
      <Field label="Ý tưởng video" hint="Ví dụ: Nhân vật review sản phẩm trong phòng khách ngày Tết">
        <textarea className={inputClass} rows={3} value={c.idea} onChange={(e) => set("idea", e.target.value)} />
      </Field>
      <Field label="Lời thoại">
        <Choice value={c.dialogue} options={[[true, "Có thoại"], [false, "Không thoại"]]} onChange={(v) => set("dialogue", v)} />
      </Field>
      {c.dialogue && (
        <>
          <Field label="Vùng miền">
            <Choice value={c.region} options={[["bac", "Miền Bắc"], ["nam", "Miền Nam – Sài Gòn"], ["tay", "Miền Tây"]]} onChange={(v) => set("region", v)} />
          </Field>
          <Field label="Giọng">
            <Choice value={c.voice} options={[["nu", "Nữ"], ["nam", "Nam"]]} onChange={(v) => set("voice", v)} />
          </Field>
          <Field label="Tốc độ nói">
            <Choice value={c.speechRate} options={[[0.8, "Chậm"], [1, "Vừa"], [1.2, "Nhanh"], [1.4, "Rất nhanh"]]} onChange={(v) => set("speechRate", v)} />
          </Field>
          <Field label="Cách nói" hint="Tự nhiên: AI tự viết lời theo ý chính. Nguyên văn: nhân vật nói đúng lời bạn nhập.">
            <Choice value={c.speechMode} options={[["tu_nhien", "Tự nhiên"], ["nguyen_van", "Nguyên văn"]]} onChange={(v) => set("speechMode", v)} />
          </Field>
          {c.speechMode === "nguyen_van" && (
            <Field label="Lời thoại nguyên văn">
              <textarea className={inputClass} rows={4} value={c.verbatimScript} onChange={(e) => set("verbatimScript", e.target.value)} />
            </Field>
          )}
        </>
      )}
      <Field label={`Số phân cảnh: ${c.sceneCount}`} hint={data.costEstimate?.note}>
        <input type="range" min={1} max={12} value={c.sceneCount} onChange={(e) => set("sceneCount", Number(e.target.value))} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <Button className="self-end" busy={saving} onClick={save}>
        Lưu và tiếp tục
      </Button>
    </Card>
  );
}
