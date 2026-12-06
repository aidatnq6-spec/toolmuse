import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { resolveKitChoice } from "@/lib/brand/kits";
import { brandError } from "@/lib/brand/respond";
import { youtubeUrl } from "@/lib/google/reference";
import { jsonError, requireApiKey, withUser } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";
import { ideaConfig, projectTitle } from "@/lib/project/idea";
import { validateReferenceVideo } from "@/lib/project/upload";
import { deleteObject, projectKey, putObject } from "@/lib/storage";

const isWebLink = (v: string) => /^https?:\/\//i.test(v) && URL.canParse(v);
const blankAsMissing = (v: unknown) => (typeof v === "string" && !v.trim() ? undefined : v);

const Body = z.object({
  idea: z.string().trim().max(2000, "Ý tưởng tối đa 2000 ký tự").default(""),
  article: z.preprocess(blankAsMissing, z.string().trim().max(20_000, "Bài viết tối đa 20.000 ký tự").optional()),
  articleUrl: z.preprocess(blankAsMissing, z.string().trim().max(2000).refine(isWebLink, "Link bài viết không hợp lệ").optional()),
  referenceUrl: z.preprocess(blankAsMissing, z.string().trim().max(2000).optional()),
  sceneCount: z.number().int().min(1).max(12).default(4),
  aspectRatio: z.enum(["9:16", "16:9"]).default("9:16"),
  dialogue: z.boolean().default(false),
  brandKitId: z.string().nullable().optional(),
});

/** JSON, or a form with the same JSON in `data` plus a sample `video` file. */
async function readBody(req: Request): Promise<{ data: unknown; video: File | null }> {
  try {
    if (!req.headers.get("content-type")?.startsWith("multipart/form-data")) return { data: await req.json(), video: null };
    const form = await req.formData();
    const video = form.get("video");
    return { data: JSON.parse(String(form.get("data"))), video: video instanceof File ? video : null };
  } catch {
    return { data: null, video: null };
  }
}

/** Creates a project from an idea, an article or a sample video, and starts writing its script right away. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const { data, video } = await readBody(req);
    const body = Body.safeParse(data);
    if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Dữ liệu không hợp lệ", 400);
    const input = body.data;

    const sample = !!video || !!input.referenceUrl;
    if (!input.idea && (sample || (!input.article && !input.articleUrl))) return jsonError(sample ? "Nhập chủ đề video của bạn" : "Nhập ý tưởng cho video", 400);
    if (sample && env.MEDIA_MODE === "offline") return jsonError("Máy đang ở chế độ thử (offline) nên chưa phân tích được video mẫu", 400);
    if (input.referenceUrl) {
      const youtube = youtubeUrl(input.referenceUrl);
      if (!youtube) return jsonError("Chỉ đọc được link YouTube. Với TikTok, Facebook, hãy tải file video lên", 400);
      input.referenceUrl = youtube;
    }
    const bytes = video && Buffer.from(await video.arrayBuffer());
    if (bytes) {
      const check = validateReferenceVideo(bytes);
      if (!check.ok) return jsonError(check.message, 400);
    }

    // Check the key before writing anything, so a missing key leaves no empty project behind.
    const noKey = await requireApiKey(user.id);
    if (noKey) return noKey;

    let brandKitId: string | null;
    try {
      brandKitId = await resolveKitChoice(user.id, input.brandKitId);
    } catch (e) {
      return brandError(e);
    }

    const project = await db.project.create({
      data: { userId: user.id, title: projectTitle(input), config: ideaConfig(input), status: "scripting", brandKitId },
    });
    const storageKey = projectKey(user.id, project.id, `reference/${randomUUID()}.mp4`);
    try {
      if (bytes) {
        await putObject(storageKey, bytes, "video/mp4");
        await db.asset.create({ data: { projectId: project.id, kind: "reference", storageKey, mime: "video/mp4", order: 0 } });
      }
      await enqueue({ userId: user.id, projectId: project.id, type: "script" });
    } catch (err) {
      // Never leave a project waiting on a script job that does not exist.
      if (bytes) await deleteObject(storageKey).catch(() => {});
      await db.project.delete({ where: { id: project.id } });
      throw err;
    }
    return Response.json({ id: project.id });
  });
