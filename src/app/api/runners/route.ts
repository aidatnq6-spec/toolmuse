import { db } from "@/lib/db";
import { withUser } from "@/lib/http";
import { TemplateInfoSchema, type TemplateInfo } from "@/lib/build/catalog";
import { newRunnerToken } from "@/lib/build/runner-auth";
import { runnerOnline } from "@/lib/build/status";

/** The user's build machine: online or not, what it has, and its templates (hidden ones flagged). */
export const GET = (req: Request) =>
  withUser(req, async (user) => {
    const runner = await db.runner.findUnique({ where: { userId: user.id } });
    if (!runner) return Response.json({ runner: null });
    const templates = TemplateInfoSchema.array().safeParse(runner.templates);
    return Response.json({
      runner: {
        name: runner.name,
        online: runnerOnline(runner.lastSeenAt),
        lastSeenAt: runner.lastSeenAt?.toISOString() ?? null,
        machine: runner.machine,
        templates: (templates.success ? templates.data : ([] as TemplateInfo[])).map((t) => ({ ...t, hidden: runner.hiddenTemplates.includes(t.id) })),
      },
    });
  });

/** New connection code for the user's build machine; replaces the old one. The only time the code is shown. */
export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const { token, hash } = newRunnerToken();
    await db.runner.upsert({ where: { userId: user.id }, create: { userId: user.id, tokenHash: hash }, update: { tokenHash: hash } });
    return Response.json({ token });
  });
