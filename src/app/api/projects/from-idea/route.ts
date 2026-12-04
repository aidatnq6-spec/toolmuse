import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, requireApiKey, withUser } from "@/lib/http";
import { enqueue } from "@/lib/jobs/queue";
import { ideaConfig, ideaTitle } from "@/lib/project/idea";

const Body = z.object({
  idea: z.string().trim().min(1, "Nhập ý tưởng cho video").max(2000, "Ý tưởng tối đa 2000 ký tự"),
  sceneCount: z.number().int().min(1).max(12).default(4),
  aspectRatio: z.enum(["9:16", "16:9"]).default("9:16"),
  dialogue: z.boolean().default(false),
});

/** Creates a project from one sentence and starts writing its script right away. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return jsonError(body.error.issues[0]?.message ?? "Dữ liệu không hợp lệ", 400);

    // Check the key before writing anything, so a missing key leaves no empty project behind.
    const noKey = await requireApiKey(user.id);
    if (noKey) return noKey;

    const project = await db.project.create({
      data: { userId: user.id, title: ideaTitle(body.data.idea), config: ideaConfig(body.data), status: "scripting" },
    });
    try {
      await enqueue({ userId: user.id, projectId: project.id, type: "script" });
    } catch (err) {
      // Never leave a project waiting on a script job that does not exist.
      await db.project.delete({ where: { id: project.id } });
      throw err;
    }
    return Response.json({ id: project.id });
  });
