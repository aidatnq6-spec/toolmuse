import { z } from "zod";
import templates from "../../../config/templates.json";
import { env } from "@/lib/env";

export type Template = { id: string; name: string; description: string; scriptGuidance: string };

export const getTemplates = (): Template[] => templates;
export const getTemplate = (id: string): Template | undefined => templates.find((t) => t.id === id);

export const VISUAL_STYLES = ["Vlog thực tế", "Studio", "Ngoài trời", "Cinematic"] as const;
export const MOODS = ["Vui tươi năng lượng", "Nhẹ nhàng", "Chuyên gia"] as const;
export const REGIONS = { bac: "Miền Bắc", nam: "Miền Nam – Sài Gòn", tay: "Miền Tây" } as const;
export const SPEECH_RATES = [0.8, 1, 1.2, 1.4] as const;

export const ProjectConfigSchema = z
  .object({
    templateId: z.string().refine((id) => !!getTemplate(id), "Mẫu kịch bản không tồn tại"),
    faceMode: z.enum(["lo_mat", "pov"]),
    visualStyle: z.string().min(1).max(60),
    mood: z.string().min(1).max(60),
    idea: z.string().trim().max(2000),
    productName: z.string().trim().min(1, "Nhập tên sản phẩm").max(300),
    dialogue: z.boolean(),
    region: z.enum(["bac", "nam", "tay"]),
    voice: z.enum(["nu", "nam"]),
    speechRate: z.union(SPEECH_RATES.map((r) => z.literal(r)) as unknown as [z.ZodLiteral<0.8>, z.ZodLiteral<1>, z.ZodLiteral<1.2>, z.ZodLiteral<1.4>]),
    speechMode: z.enum(["tu_nhien", "nguyen_van"]),
    verbatimScript: z.string().max(5000).optional(),
    sceneCount: z.number().int().min(1).max(12),
  })
  .refine((c) => c.speechMode !== "nguyen_van" || !!c.verbatimScript?.trim(), {
    path: ["verbatimScript"],
    message: "Nhập lời thoại khi chọn nói nguyên văn",
  });

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

export function estimateGoogleCost(config: ProjectConfig): { seconds: number; note: string } {
  const seconds = config.sceneCount * env.SCENE_SECONDS;
  return { seconds, note: `${config.sceneCount} cảnh × ${env.SCENE_SECONDS} giây = ${seconds} giây video Gemini Omni (tính phí theo giây trên tài khoản Google của bạn)` };
}
