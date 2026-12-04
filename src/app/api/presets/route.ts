import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, withUser } from "@/lib/http";
import { ProjectConfigDraftSchema } from "@/lib/project/options";

const Body = z.object({ name: z.string().trim().min(1, "Đặt tên cho mẫu").max(60), config: z.record(z.string(), z.unknown()) });

/** Fields that belong to one video, never to a reusable preset. */
const PER_VIDEO = ["idea", "productName", "verbatimScript", "article", "articleUrl", "referenceUrl"] as const;

export const GET = (req: Request) =>
  withUser(req, async (user) => {
    const presets = await db.userPreset.findMany({ where: { userId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true, config: true } });
    return Response.json({ presets });
  });

/** "Lưu mẫu": save the sidebar settings under a name (same name overwrites). */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ", 400);
    const config = { ...parsed.data.config };
    for (const k of PER_VIDEO) delete config[k];
    const draft = ProjectConfigDraftSchema.safeParse(config);
    if (!draft.success) return jsonError("Cài đặt không hợp lệ", 400);
    const preset = await db.userPreset.upsert({
      where: { userId_name: { userId: user.id, name: parsed.data.name } },
      create: { userId: user.id, name: parsed.data.name, config: draft.data },
      update: { config: draft.data },
    });
    return Response.json({ id: preset.id });
  });
