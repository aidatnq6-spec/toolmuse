import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getOwnedProject, jsonError, notFound, withUser } from "@/lib/http";
import { ProjectConfigSchema, getVoicePreset, pickValidDraft } from "@/lib/project/options";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Save the project config. `?draft=1` (Studio autosave) accepts any subset of valid fields and merges it
 * into what is stored; without it the full config must be valid.
 */
export const PUT = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const project = await getOwnedProject(user.id, (await params).id);
    if (!project) return notFound();
    const body = await req.json().catch(() => null);

    if (new URL(req.url).searchParams.get("draft") === "1") {
      const { valid, invalid } = pickValidDraft(body);
      if (!Object.keys(valid).length && invalid.length) return jsonError("Cấu hình không hợp lệ", 400);
      const merged: Record<string, unknown> = { ...((project.config ?? {}) as Record<string, unknown>), ...valid };
      // A voice from another region would make the stored config invalid for every later job.
      const preset = typeof merged.voicePreset === "string" ? getVoicePreset(merged.voicePreset) : undefined;
      if (valid.voicePreset && preset && merged.region && preset.region !== merged.region) {
        merged.voicePreset = (project.config as Record<string, unknown> | null)?.voicePreset;
        if (merged.voicePreset === undefined) delete merged.voicePreset;
        invalid.push("voicePreset");
      }
      await db.project.update({ where: { id: project.id }, data: { config: merged as Prisma.InputJsonObject } });
      return Response.json({ ok: true, invalid, valid: ProjectConfigSchema.safeParse(merged).success });
    }

    const parsed = ProjectConfigSchema.safeParse(body);
    if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Cấu hình không hợp lệ", 400);
    await db.project.update({ where: { id: project.id }, data: { config: parsed.data } });
    return Response.json({ ok: true, valid: true });
  });
