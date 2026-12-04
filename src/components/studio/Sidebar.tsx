"use client";
import { useEffect, useRef, useState } from "react";
import { HOOKS, MOODS, ProjectConfigSchema, REGIONS, VISUAL_STYLES, VOICE_PRESETS, getTemplates, type ProjectConfig } from "@/lib/project/options";
import type { StepState } from "@/lib/project/step-state";
import { ErrorText, Segmented, SelectField, api, inputClass, jsonInit } from "@/components/ui";
import { ImageSlots } from "@/components/studio/ImageSlots";
import { StepButtons } from "@/components/studio/StepButtons";
import type { StudioProps } from "@/components/studio/Studio";
import { IDEA_TEMPLATE_ID, PRODUCT_ONLY_STYLES, hasProduct, productCtx } from "@/lib/project/product";

type Cfg = Omit<ProjectConfig, "verbatimScript"> & { verbatimScript: string };

const DEFAULTS: Cfg = {
  templateId: "review",
  faceMode: "lo_mat",
  visualStyle: "Vlog thực tế",
  mood: "Vui tươi, năng lượng",
  idea: "",
  productName: "",
  dialogue: true,
  region: "nam",
  voice: "nu",
  voicePreset: "nam-nu-chuan",
  speechRate: 1,
  speechMode: "tu_nhien",
  verbatimScript: "",
  hook: "auto",
  aspectRatio: "9:16",
  videoProvider: "google",
  autoRetry: 0,
  sceneCount: 4,
};

type Preset = { id: string; name: string; config: Partial<Cfg> };

/** Left column: inputs, every option of the video, the preset picker and the four step buttons. */
export function Sidebar({
  data,
  refresh,
  st,
  sceneSeconds,
  onMerge,
}: StudioProps & { st: StepState; sceneSeconds: number; onMerge: () => void }) {
  const id = data.project.id;
  const [cfg, setCfg] = useState<Cfg>(() => ({ ...DEFAULTS, ...(data.project.config as Partial<Cfg>) }));
  const [invalidField, setInvalidField] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<number | null>(null);
  const [presets, setPresets] = useState<Preset[]>([]);
  const first = useRef(true);

  // Sales templates and the price hook need a product; without one only the idea template fits (never switched silently).
  const noProduct = !hasProduct(productCtx(cfg, data.assets));
  const set = <K extends keyof Cfg>(k: K, v: Cfg[K]) => {
    setInvalidField(null);
    setCfg((c) => ({ ...c, [k]: v }));
  };

  // Autosave 600 ms after the last change (valid fields only; the server reports the rest).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      fetch(`/api/projects/${id}/config?draft=1`, jsonInit("PUT", cfg)).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [cfg, id]);

  useEffect(() => {
    api<{ presets: Preset[] }>("/api/presets").then((r) => setPresets(r.presets)).catch(() => {});
  }, []);

  function setRegion(region: Cfg["region"]) {
    const preset = VOICE_PRESETS.find((v) => v.region === region && v.gender === cfg.voice) ?? VOICE_PRESETS.find((v) => v.region === region)!;
    setCfg((c) => ({ ...c, region, voicePreset: preset.id, voice: preset.gender }));
  }

  function setVoicePreset(presetId: string) {
    const preset = VOICE_PRESETS.find((v) => v.id === presetId)!;
    setCfg((c) => ({ ...c, voicePreset: preset.id, voice: preset.gender }));
  }

  async function savePreset() {
    const name = prompt("Tên mẫu cài đặt:", "Mẫu của tôi")?.trim();
    if (!name) return;
    await api("/api/presets", jsonInit("POST", { name, config: cfg })).catch((e) => setError(e.message));
    setPresets((await api<{ presets: Preset[] }>("/api/presets")).presets);
  }

  function applyPreset(presetId: string) {
    const p = presets.find((x) => x.id === presetId);
    if (p) setCfg((c) => ({ ...c, ...p.config }));
  }

  /** ① validates the whole form, saves it, then asks Gemini for the script. */
  async function step(n: 1 | 2 | 3 | 4) {
    setError(undefined);
    if (n === 4) return onMerge();
    setBusy(n);
    try {
      if (n === 1) {
        if (!data.assets.some((a) => a.kind === "product")) throw new Error("Cần ít nhất 1 ảnh sản phẩm");
        const parsed = ProjectConfigSchema.safeParse({ ...cfg, verbatimScript: cfg.speechMode === "nguyen_van" ? cfg.verbatimScript : undefined });
        if (!parsed.success) {
          const field = String(parsed.error.issues[0]?.path[0] ?? "");
          setInvalidField(field);
          document.getElementById(`f-${field}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          throw new Error(parsed.error.issues[0]?.message ?? "Hãy hoàn tất phần cài đặt");
        }
        if (data.scenes.length && !confirm("Lập lại kịch bản sẽ xóa các cảnh, ảnh và video hiện có. Tiếp tục?")) return;
        await api(`/api/projects/${id}/config`, jsonInit("PUT", parsed.data));
        await api(`/api/projects/${id}/script`, { method: "POST" });
      }
      if (n === 2) await api(`/api/projects/${id}/scenes/images`, { method: "POST" });
      if (n === 3) await api(`/api/projects/${id}/scenes/videos`, { method: "POST" });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const ring = (field: string) => (invalidField === field ? "rounded-lg ring-2 ring-red-500" : "");
  const voices = VOICE_PRESETS.filter((v) => v.region === cfg.region);
  const total = cfg.sceneCount * sceneSeconds;

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-border bg-card lg:w-[340px] lg:border-b-0 lg:border-r">
      <div className="flex-1 space-y-5 p-4 lg:overflow-y-auto">
        <ImageSlots data={data} refresh={refresh} />

        <div className="flex gap-2">
          <select className={`${inputClass} min-w-0 flex-1 py-1.5`} defaultValue="" onChange={(e) => applyPreset(e.target.value)}>
            <option value="" disabled>
              {presets.length ? "Chọn mẫu cài đặt" : "Chưa có mẫu cài đặt"}
            </option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button onClick={savePreset} className="shrink-0 rounded-lg px-2 text-xs font-semibold text-accent hover:bg-card-2">
            Lưu mẫu
          </button>
        </div>

        <section className="space-y-2">
          <h3 className="section-title">Kiểu video</h3>
          <SelectField
            label="Mẫu kịch bản"
            value={cfg.templateId}
            options={getTemplates().map((t) => [t.id, noProduct && t.id !== IDEA_TEMPLATE_ID ? `${t.name} — cần tên hoặc ảnh sản phẩm` : t.name] as const)}
            disabled={(v) => noProduct && v !== IDEA_TEMPLATE_ID}
            onChange={(v) => set("templateId", v)}
          />
          <Segmented value={cfg.faceMode} options={[["lo_mat", "Lộ mặt"], ["pov", "POV"]]} onChange={(v) => set("faceMode", v)} />
          <SelectField
            label="Phong cách hình ảnh"
            value={cfg.visualStyle}
            options={VISUAL_STYLES.map((s) => [s, noProduct && PRODUCT_ONLY_STYLES.includes(s) ? `${s} — cần sản phẩm` : s] as const)}
            disabled={(v) => noProduct && PRODUCT_ONLY_STYLES.includes(v)}
            onChange={(v) => set("visualStyle", v)}
          />
          <SelectField label="Biểu cảm / thần thái" value={cfg.mood} options={MOODS.map((s) => [s, s] as const)} onChange={(v) => set("mood", v)} />
        </section>

        <section className="space-y-2">
          <h3 className="section-title">Ý tưởng video</h3>
          <div id="f-idea" className={ring("idea")}>
            <textarea
              className={`${inputClass} w-full`}
              rows={4}
              value={cfg.idea}
              placeholder={
                noProduct
                  ? "Ví dụ: cô gái 20 tuổi dắt con mèo đi dạo trên bãi biển lúc hoàng hôn."
                  : "Ví dụ: Tạo video nhân vật review sản phẩm… Yêu cầu giữ nguyên nhân vật, bối cảnh, sản phẩm."
              }
              onChange={(e) => set("idea", e.target.value)}
            />
          </div>
          <div id="f-productName" className={ring("productName")}>
            <input className={`${inputClass} w-full`} value={cfg.productName} placeholder="Tên sản phẩm (tuỳ chọn, dán từ shop)" onChange={(e) => set("productName", e.target.value)} />
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="section-title">Lời thoại</h3>
          <Segmented value={cfg.dialogue} options={[[false, "Không thoại"], [true, "Có thoại"]]} onChange={(v) => set("dialogue", v)} />
          {cfg.dialogue && (
            <>
              <SelectField label="Vùng miền" value={cfg.region} options={Object.entries(REGIONS) as [Cfg["region"], string][]} onChange={setRegion} />
              <SelectField label="Giọng" value={cfg.voicePreset} options={voices.map((v) => [v.id, v.label] as const)} onChange={setVoicePreset} />
              <p className="pt-1 text-[11px] font-bold uppercase tracking-wider text-muted">Nâng cao · nhanh · tự chọn · nguyên văn</p>
              <p className="text-xs text-muted">Tốc độ nói</p>
              <Segmented size="sm" value={cfg.speechRate} options={[[0.8, "Chậm rãi"], [1, "Vừa"], [1.2, "Nhanh"], [1.4, "Rất nhanh"]]} onChange={(v) => set("speechRate", v)} />
              <SelectField
                label="Kiểu mở đầu (hook cảnh 1)"
                value={cfg.hook}
                options={(Object.entries(HOOKS) as [Cfg["hook"], string][]).filter(([k]) => !noProduct || k !== "gia_soc" || cfg.hook === "gia_soc")}
                onChange={(v) => set("hook", v)}
              />
              <p className="text-xs text-muted">Cách nói</p>
              <Segmented size="sm" value={cfg.speechMode} options={[["tu_nhien", "Tự nhiên"], ["long_tieng", "Lồng tiếng"], ["nguyen_van", "Nguyên văn"]]} onChange={(v) => set("speechMode", v)} />
              <p className="text-[11px] leading-snug text-muted">
                {cfg.speechMode === "tu_nhien" && `AI tự viết lời theo ${noProduct ? "ý tưởng của video" : "ý chính về sản phẩm"}, nhân vật nói trước camera.`}
                {cfg.speechMode === "long_tieng" && "Giọng đọc ngoài khung hình, nhân vật không nhép miệng."}
                {cfg.speechMode === "nguyen_van" && "Nhân vật nói đúng lời thoại bạn nhập, AI chỉ chia vào các cảnh."}
              </p>
              {cfg.speechMode === "nguyen_van" && (
                <div id="f-verbatimScript" className={ring("verbatimScript")}>
                  <textarea className={`${inputClass} w-full`} rows={4} value={cfg.verbatimScript} placeholder="Lời thoại nguyên văn" onChange={(e) => set("verbatimScript", e.target.value)} />
                </div>
              )}
            </>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="section-title">Kỹ thuật</h3>
          <div className="grid grid-cols-2 gap-2">
            <label id="f-sceneCount" className={`flex flex-col gap-1 rounded-lg bg-card-2 px-3 py-2 ${ring("sceneCount")}`}>
              <span className="text-[10px] font-bold uppercase tracking-wider text-accent/80">Số cảnh</span>
              <input type="number" min={1} max={12} value={cfg.sceneCount} onChange={(e) => set("sceneCount", Math.max(1, Math.min(12, Number(e.target.value) || 1)))} className="bg-transparent text-sm font-medium outline-none" />
            </label>
            <SelectField label="Tỷ lệ" value={cfg.aspectRatio} options={[["9:16", "9:16"], ["16:9", "16:9"]]} onChange={(v) => set("aspectRatio", v)} />
          </div>
          <SelectField
            id="f-videoProvider"
            label="Nguồn tạo video"
            value={cfg.videoProvider}
            options={[
              ["google", data.mediaMode === "google" ? "Google · Gemini Omni" : "Google · Gemini Omni (đang ở chế độ thử)"],
              ["openrouter", "OpenRouter · Veo 3.1 Lite"],
            ]}
            onChange={(v) => set("videoProvider", v)}
          />
          {cfg.videoProvider === "openrouter" && (
            <p className="text-[11px] leading-snug text-muted">
              Gọi thật qua OpenRouter, trừ tiền tài khoản OpenRouter của bạn (~0,05 USD/giây). Nhập key ở <a href="/cai-dat" className="text-accent underline">Cài đặt</a>.
            </p>
          )}
          <SelectField
            label="Tự tạo lại khi lỗi"
            value={String(cfg.autoRetry) as "0" | "1" | "2"}
            options={[["0", "Không"], ["1", "1 lần"], ["2", "2 lần"]]}
            onChange={(v) => set("autoRetry", Number(v) as 0 | 1 | 2)}
          />
          <p className="text-[11px] text-muted">
            Mỗi cảnh ~{sceneSeconds} giây. Tổng khoảng <span className="font-semibold text-accent">{total} giây</span>.
          </p>
        </section>
      </div>

      <div className="space-y-2 border-t border-border bg-card p-3 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40">
        <ErrorText>{error}</ErrorText>
        <StepButtons st={st} busy={busy} onStep={step} />
      </div>
    </aside>
  );
}
