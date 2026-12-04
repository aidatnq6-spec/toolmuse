import { z } from "zod";
import templates from "../../../config/templates.json";
import { env } from "@/lib/env";

export type Template = { id: string; name: string; description: string; scriptGuidance: string };

export const getTemplates = (): Template[] => templates;
export const getTemplate = (id: string): Template | undefined => templates.find((t) => t.id === id);

export const VISUAL_STYLES = ["Vlog thực tế", "Điện ảnh", "Studio sản phẩm", "Livestream bán hàng", "Hoài cổ 90s"] as const;
export const MOODS = ["Tự nhiên, điềm đạm", "Vui tươi, năng lượng", "Sang trọng", "Hài hước"] as const;
export const REGIONS = { bac: "Miền Bắc (Hà Nội)", nam: "Miền Nam (Sài Gòn)", tay: "Miền Tây" } as const;
export const SPEECH_RATES = [0.8, 1, 1.2, 1.4] as const;

export type Region = keyof typeof REGIONS;
export type VoicePreset = { id: string; region: Region; gender: "nu" | "nam"; label: string; style: string };

export const VOICE_PRESETS: VoicePreset[] = [
  { id: "bac-nu-chuan", region: "bac", gender: "nu", label: "Nữ Hà Nội (Chuẩn)", style: "rõ ràng, chuẩn mực, thân thiện" },
  { id: "bac-nu-ngot", region: "bac", gender: "nu", label: "Nữ Hà Nội (Ngọt ngào)", style: "nhẹ nhàng, ngọt ngào, truyền cảm" },
  { id: "bac-nam-chuan", region: "bac", gender: "nam", label: "Nam Hà Nội (Chuẩn)", style: "trầm ấm, chắc chắn, đáng tin" },
  { id: "nam-nu-chuan", region: "nam", gender: "nu", label: "Nữ Sài Gòn (Chuẩn)", style: "tự nhiên, thân thiện, dễ nghe" },
  { id: "nam-nu-tre", region: "nam", gender: "nu", label: "Nữ Sài Gòn (Trẻ trung)", style: "trẻ trung, nhí nhảnh, nhiều cảm xúc" },
  { id: "nam-nam-chuan", region: "nam", gender: "nam", label: "Nam Sài Gòn (Chuẩn)", style: "tự nhiên, gần gũi, rõ ràng" },
  { id: "nam-nam-nangdong", region: "nam", gender: "nam", label: "Nam Sài Gòn (Năng động)", style: "năng động, hào hứng, tốc độ nhanh" },
  { id: "tay-nu-mocmac", region: "tay", gender: "nu", label: "Nữ miền Tây (Mộc mạc)", style: "mộc mạc, chân thành, dễ thương" },
  { id: "tay-nam-chanchat", region: "tay", gender: "nam", label: "Nam miền Tây (Chân chất)", style: "chân chất, hiền lành, vui vẻ" },
];
export const getVoicePreset = (id: string) => VOICE_PRESETS.find((v) => v.id === id);
const defaultPreset = (region: Region, gender: "nu" | "nam") =>
  VOICE_PRESETS.find((v) => v.region === region && v.gender === gender)!.id;

export const HOOKS = {
  auto: "Tự chọn (AI quyết định)",
  cau_hoi: "Câu hỏi gây tò mò",
  bat_ngo: "Phản ứng bất ngờ",
  van_de: "Nêu vấn đề",
  gia_soc: "Giá sốc/ưu đãi",
} as const;
export type HookId = keyof typeof HOOKS;

const speechRate = z.union(SPEECH_RATES.map((r) => z.literal(r)) as unknown as [z.ZodLiteral<0.8>, z.ZodLiteral<1>, z.ZodLiteral<1.2>, z.ZodLiteral<1.4>]);

const fields = {
  templateId: z.string().refine((id) => !!getTemplate(id), "Mẫu kịch bản không tồn tại"),
  faceMode: z.enum(["lo_mat", "pov"]),
  visualStyle: z.enum(VISUAL_STYLES),
  mood: z.enum(MOODS),
  idea: z.string().trim().max(2000),
  productName: z.string().trim().max(300),
  /** Source material, when the video starts from an article or a sample video (uploaded samples are assets). */
  article: z.string().trim().max(20_000, "Bài viết tối đa 20.000 ký tự").optional(),
  articleUrl: z.string().trim().max(2000).optional(),
  referenceUrl: z.string().trim().max(2000).optional(),
  dialogue: z.boolean(),
  region: z.enum(["bac", "nam", "tay"]),
  voice: z.enum(["nu", "nam"]),
  voicePreset: z.string().refine((id) => !!getVoicePreset(id), "Giọng không tồn tại"),
  speechRate,
  speechMode: z.enum(["tu_nhien", "long_tieng", "nguyen_van"]),
  verbatimScript: z.string().max(5000).optional(),
  hook: z.enum(Object.keys(HOOKS) as [HookId, ...HookId[]]),
  aspectRatio: z.enum(["9:16", "16:9"]),
  /** Where scene videos are made: Google (Gemini Omni) or OpenRouter (Veo 3.1 Lite). */
  videoProvider: z.enum(["google", "openrouter"]),
  autoRetry: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  sceneCount: z.number().int().min(1).max(12),
};

/** Upgrades v1 configs (before the Studio screen) and derives the voice gender from the preset. */
export function upgradeConfig(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const c = { ...(raw as Record<string, unknown>) };
  const region = (["bac", "nam", "tay"].includes(c.region as string) ? c.region : "nam") as Region;
  if (!c.voicePreset) c.voicePreset = defaultPreset(region, c.voice === "nam" ? "nam" : "nu");
  const preset = getVoicePreset(String(c.voicePreset));
  if (preset) c.voice = preset.gender;
  if (!(VISUAL_STYLES as readonly string[]).includes(c.visualStyle as string)) c.visualStyle = VISUAL_STYLES[0];
  if (!(MOODS as readonly string[]).includes(c.mood as string)) c.mood = MOODS[0];
  c.hook ??= "auto";
  c.aspectRatio ??= "9:16";
  c.videoProvider ??= "google";
  c.autoRetry ??= 0;
  return c;
}

export const ProjectConfigSchema = z.preprocess(
  upgradeConfig,
  z
    .object(fields)
    .refine((c) => c.speechMode !== "nguyen_van" || !!c.verbatimScript?.trim(), {
      path: ["verbatimScript"],
      message: "Nhập lời thoại khi chọn nói nguyên văn",
    })
    .refine((c) => getVoicePreset(c.voicePreset)?.region === c.region, {
      path: ["voicePreset"],
      message: "Giọng không thuộc vùng miền đã chọn",
    }),
);

/** Autosave while the user is still filling the sidebar: every field optional, but each given one must be valid. */
export const ProjectConfigDraftSchema = z.object(fields).partial();

/** Keeps the draft fields that are valid on their own; returns the names of the ones that are not. */
export function pickValidDraft(body: unknown): { valid: Partial<ProjectConfig>; invalid: string[] } {
  const valid: Record<string, unknown> = {};
  const invalid: string[] = [];
  if (body && typeof body === "object") {
    for (const [key, value] of Object.entries(body)) {
      const schema = (fields as Record<string, z.ZodType>)[key];
      if (!schema) continue;
      const r = schema.safeParse(value);
      if (r.success) valid[key] = r.data;
      else invalid.push(key);
    }
  }
  return { valid: valid as Partial<ProjectConfig>, invalid };
}

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

/** Approximate USD per second of 720p video (Gemini Omni 1.2 Flash; OpenRouter Veo 3.1 Lite "from" price). */
export const VIDEO_USD_PER_SECOND = { google: 0.07, openrouter: 0.05 } as const;

export function estimateVideoCost(config: ProjectConfig): { seconds: number; usd: number; note: string } {
  const seconds = config.sceneCount * env.SCENE_SECONDS;
  const usd = seconds * VIDEO_USD_PER_SECOND[config.videoProvider];
  const where = config.videoProvider === "openrouter" ? "OpenRouter · Veo 3.1 Lite (tài khoản OpenRouter)" : "Gemini Omni (tài khoản Google)";
  return { seconds, usd, note: `${config.sceneCount} cảnh × ${env.SCENE_SECONDS} giây = ${seconds} giây video ${where}, ước tính ~${usd.toFixed(2)} USD` };
}
