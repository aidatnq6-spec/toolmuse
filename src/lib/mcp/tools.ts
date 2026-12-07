import { randomUUID } from "node:crypto";
import type { Build, User } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { TemplateInfoSchema } from "@/lib/build/catalog";
import { releaseProjects } from "@/lib/build/runner-builds";
import { appendLog, BUILD_OVER } from "@/lib/build/status";
import { starterForCache } from "@/lib/library/prompt";
import { listUsableTemplates } from "@/lib/library/templates";
import { enqueueRenderSheet } from "@/lib/jobs/render-sheet";
import { libraryAccess } from "@/lib/billing/entitlements";
import { expiredMessage } from "@/lib/library/access";
import { brandHandoff, brandPromptBlock } from "@/lib/brand/handoff";
import { resolveKitChoice } from "@/lib/brand/kits";
import { deleteObject, headObject, projectKey, signedPutUrl, signedUrl } from "@/lib/storage";

/** What a tool answers: data for Claude, or a Vietnamese error it can show the user. */
export type ToolResult = { ok: true; data: object } | { ok: false; error: string };
const ok = (data: object): ToolResult => ({ ok: true, data });
const err = (error: string): ToolResult => ({ ok: false, error });

const VIDEO_MAX_BYTES = 2 * 1024 ** 3;
const LINK_MINUTES = 60;
const NO_BUILD = "Không tìm thấy việc dựng";
const projectUrl = (base: string, projectId: string) => `${base.replace(/\/$/, "")}/du-an/${projectId}`;

export async function listTemplates(user: User, baseUrl: string): Promise<ToolResult> {
  const mau = await listUsableTemplates(user.id);
  return ok((await libraryAccess(user)).allowed ? { mau } : { mau, het_han: expiredMessage(baseUrl) });
}

export type StartArgs = { mau: string; thu_muc?: string; kich_ban?: string; ghi_chu?: string; thuong_hieu?: string };

const KIT_NOT_FOUND = "Không tìm thấy thương hiệu";

/** The MCP `thuong_hieu` argument as a kit id: omitted = default, "khong" = none, else a kit name or id. */
async function kitFromArg(userId: string, arg: string | undefined): Promise<{ id: string | null } | { error: string }> {
  const wanted = arg?.trim();
  if (!wanted) return { id: await resolveKitChoice(userId, undefined) };
  if (wanted.toLowerCase() === "khong") return { id: null };
  const kits = await db.brandKit.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true } });
  const kit = kits.find((k) => k.id === wanted) ?? kits.find((k) => k.name === wanted) ?? kits.find((k) => k.name.toLowerCase() === wanted.toLowerCase());
  if (kit) return { id: kit.id };
  return { error: kits.length ? `${KIT_NOT_FOUND}. Bạn có: ${kits.map((k) => k.name).join(", ")}` : `${KIT_NOT_FOUND}. Bạn chưa có thương hiệu nào` };
}

/** Starts a build of a library template: a project, a running build, and everything Claude needs to do it. */
export async function startBuild(user: User, args: StartArgs, baseUrl: string): Promise<ToolResult> {
  if (!(await libraryAccess(user)).allowed) return err(expiredMessage(baseUrl));
  const usable = await listUsableTemplates(user.id);
  const pick = usable.filter((t) => t.id === args.mau || t.slug === args.mau).sort((a, b) => Number(b.mine) - Number(a.mine))[0];
  if (!pick) return err("Không tìm thấy mẫu");
  const template = await db.template.findUniqueOrThrow({ where: { id: pick.id }, include: { versions: true } });
  const version = template.versions.find((v) => v.id === template.currentVersionId);
  if (!version) return err("Không tìm thấy mẫu");
  const info = TemplateInfoSchema.parse(version.info);
  const folder = args.thu_muc?.trim();
  const script = args.kich_ban?.trim();
  const note = args.ghi_chu?.trim();
  if (info.input === "footage" && !folder) return err("Mẫu này cần đường dẫn thư mục cảnh quay");
  if (info.input === "script" && !script) return err("Mẫu này cần kịch bản hoặc chủ đề");

  const kitChoice = await kitFromArg(user.id, args.thuong_hieu);
  if ("error" in kitChoice) return err(kitChoice.error);
  const brand = await brandHandoff(kitChoice.id, user.id, baseUrl);

  const cacheDir = `~/muse-mau/${template.slug}/${version.version}`;
  const starter = starterForCache(info.starterPrompt, cacheDir);
  let prompt = info.input === "footage" ? `${starter} ${folder}` : `${starter}\n${script}`;
  if (info.input === "footage" && script) prompt += `\n\nKịch bản:\n${script}`;
  if (note) prompt += `\n\nGhi chú của người dùng: ${note}`;
  if (brand) prompt += `\n\n${brandPromptBlock(brand)}`;

  const now = new Date();
  const date = now.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  const input = { ...(folder ? { folder } : {}), ...(script ? { script } : {}), ...(note ? { note } : {}) };
  const project = await db.project.create({
    data: {
      userId: user.id,
      title: `${info.name} · ${date}`,
      config: {},
      status: "rendering",
      brandKitId: kitChoice.id,
      buildTemplateId: template.slug,
      builds: {
        create: {
          userId: user.id,
          source: "mcp",
          templateId: template.slug,
          templateName: info.name,
          templateVersionId: version.id,
          templateVersion: version.version,
          input,
          status: "running",
          startedAt: now,
          lastReportAt: now,
        },
      },
    },
    include: { builds: true },
  });
  return ok({
    viec: project.builds[0].id,
    du_an_url: projectUrl(baseUrl, project.id),
    mau: { ten: info.name, phien_ban: version.version, sha256: version.sha256, link_tai: await signedUrl(version.key, LINK_MINUTES * 60), link_het_han_phut: LINK_MINUTES },
    thu_muc_cache: cacheDir,
    zip_co_thu_muc_goc: version.rootDir || null,
    lenh_mo_dau: prompt,
    thuong_hieu: brand,
    may_can: version.requirements,
    buoc_tiep: [
      "Kiểm máy theo may_can; thiếu gì thì báo người dùng trước khi làm tiếp.",
      `Nếu ${cacheDir} chưa có SKILL.md: tải link_tai, so sha256, giải nén vào ${cacheDir}${version.rootDir ? ` (lấy nội dung bên trong thư mục ${version.rootDir})` : ""}.`,
      "Làm theo lenh_mo_dau; gọi bao_tien_do sau mỗi bước lớn, dừng ngay nếu nhận dung: true.",
      "Xong: lay_link_gui_video → PUT file MP4 (Content-Type: video/mp4) → xac_nhan_video. Không làm được: bao_loi.",
    ],
  });
}

/** The user's build, if it is theirs. */
const buildOf = (user: User, id: string) => db.build.findFirst({ where: { id, userId: user.id, source: "mcp" } });

async function runningBuild(user: User, id: string): Promise<Build | ToolResult> {
  const b = await buildOf(user, id);
  if (!b) return err(NO_BUILD);
  return b.status === "running" ? b : err(BUILD_OVER);
}

export async function reportProgress(user: User, args: { viec: string; buoc?: string; nhat_ky?: string[] }): Promise<ToolResult> {
  const b = await buildOf(user, args.viec);
  if (!b) return err(NO_BUILD);
  if (b.status === "cancelled") return ok({ dung: true });
  if (b.status !== "running") return err(BUILD_OVER);
  const step = args.buoc?.trim().slice(0, 200);
  await db.build.update({
    where: { id: b.id },
    data: { ...(step ? { step } : {}), log: appendLog(b.log, (args.nhat_ky ?? []).slice(0, 200)), lastReportAt: new Date() },
  });
  return ok({ dung: false });
}

export async function videoUploadUrl(user: User, args: { viec: string; kich_thuoc: number }): Promise<ToolResult> {
  const b = await runningBuild(user, args.viec);
  if (!("id" in b)) return b;
  if (args.kich_thuoc > VIDEO_MAX_BYTES) return err("Video quá 2 GB");
  const key = projectKey(user.id, b.projectId, `builds/${b.id}/${randomUUID()}.mp4`);
  await db.build.update({ where: { id: b.id }, data: { pendingVideoKey: key, lastReportAt: new Date() } });
  if (b.pendingVideoKey) await deleteObject(b.pendingVideoKey).catch(() => {});
  return ok({ link_gui: await signedPutUrl(key, "video/mp4", LINK_MINUTES * 60, args.kich_thuoc), khoa_tam_het_han_phut: LINK_MINUTES });
}

/** The uploaded video becomes the project's render, waiting for review. */
export async function confirmVideo(user: User, args: { viec: string }, baseUrl: string): Promise<ToolResult> {
  const b = await runningBuild(user, args.viec);
  if (!("id" in b)) return b;
  const head = b.pendingVideoKey ? await headObject(b.pendingVideoKey) : null;
  if (!b.pendingVideoKey || !head) return err("Chưa thấy video trên kho, hãy gửi lại rồi xác nhận");
  if (head.size > VIDEO_MAX_BYTES) return err("Video quá 2 GB");
  const render = await db.render.create({ data: { projectId: b.projectId, status: "done", progress: 100, outputKey: b.pendingVideoKey, settings: {} } });
  const { count } = await db.build.updateMany({
    where: { id: b.id, status: "running" },
    data: { status: "done", renderId: render.id, pendingVideoKey: null, finishedAt: new Date(), lastReportAt: new Date() },
  });
  if (!count) {
    await db.render.delete({ where: { id: render.id } });
    return err(BUILD_OVER);
  }
  await db.project.update({ where: { id: b.projectId }, data: { status: "done" } });
  await enqueueRenderSheet(render, user.id);
  return ok({ du_an_url: projectUrl(baseUrl, b.projectId) });
}

export async function reportError(user: User, args: { viec: string; ly_do: string }): Promise<ToolResult> {
  const b = await runningBuild(user, args.viec);
  if (!("id" in b)) return b;
  const reason = args.ly_do.trim().slice(0, 1000) || "Claude báo lỗi";
  await db.build.updateMany({ where: { id: b.id, status: "running" }, data: { status: "failed", error: reason, finishedAt: new Date(), lastReportAt: new Date() } });
  await releaseProjects([b.projectId]);
  return ok({ da_ghi: true });
}
