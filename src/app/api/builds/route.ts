import { z } from "zod";
import { resolveKitChoice } from "@/lib/brand/kits";
import { brandError } from "@/lib/brand/respond";
import { db } from "@/lib/db";
import { jsonError, withUser } from "@/lib/http";
import { TemplateInfoSchema } from "@/lib/build/catalog";

const Body = z.object({
  templateId: z.string().min(1).max(100),
  folder: z.string().trim().max(500).optional(),
  script: z.string().trim().max(20_000).optional(),
  note: z.string().trim().max(1000).optional(),
  brandKitId: z.string().nullable().optional(),
});

/** Send a "Mẫu dựng" job to the user's build machine: a new project plus a waiting build. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError("Dữ liệu không hợp lệ", 400);
    const { templateId, folder, script, note, brandKitId: kitChoice } = body.data;
    const runner = await db.runner.findUnique({ where: { userId: user.id } });
    if (!runner) return jsonError("Chưa kết nối máy dựng", 400);
    const templates = TemplateInfoSchema.array().safeParse(runner.templates);
    const template = templates.success ? templates.data.find((t) => t.id === templateId) : undefined;
    if (!template || runner.hiddenTemplates.includes(templateId)) return jsonError("Mẫu không còn trên máy dựng", 400);
    if (template.input === "footage" && !folder) return jsonError("Nhập đường dẫn thư mục cảnh quay", 400);
    if (template.input === "script" && !script) return jsonError("Nhập kịch bản hoặc chủ đề", 400);

    let brandKitId: string | null;
    try {
      brandKitId = await resolveKitChoice(user.id, kitChoice);
    } catch (e) {
      return brandError(e);
    }

    const date = new Date().toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const input = { ...(folder ? { folder } : {}), ...(script ? { script } : {}), ...(note ? { note } : {}) };
    const project = await db.project.create({
      data: {
        userId: user.id,
        title: `${template.name} · ${date}`,
        config: {},
        brandKitId,
        status: "rendering",
        buildTemplateId: template.id,
        builds: { create: { userId: user.id, templateId: template.id, templateName: template.name, input } },
      },
    });
    return Response.json({ projectId: project.id });
  });
