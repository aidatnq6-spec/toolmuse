import { createHash, randomUUID } from "node:crypto";
import type { Template, TemplateVersion, User } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/admin/access";
import { userFromRequest } from "@/lib/auth/session";
import { TemplateInfoSchema, type TemplateInfo } from "@/lib/build/catalog";
import { jsonError, unauthorized } from "@/lib/http";
import { libraryAccess } from "@/lib/billing/entitlements";
import { NEED_SUB, TRIAL_NO_PRIVATE } from "@/lib/library/access";
import { inspectSkillZip, ZIP_MAX_BYTES } from "@/lib/library/zip";
import { copyObject, deleteObject, headObject, objectStream } from "@/lib/storage";

export type Scope = "shared" | "mine";
export const isScope = (v: unknown): v is Scope => v === "shared" || v === "mine";

/**
 * Who may act on a scope. Shared is admin-only (404 for everyone else, like admin pages). Mine: viewing needs a
 * subscription that is running or has expired (owners keep their templates); uploading needs a paid or gift one.
 */
export async function libraryUser(req: Request, scope: Scope, need: "view" | "upload" = "view"): Promise<User | Response> {
  const user = await userFromRequest(req);
  if (scope === "shared") return user && isAdmin(user) ? user : new Response(null, { status: 404 });
  if (!user) return unauthorized();
  const access = await libraryAccess(user);
  if (need === "upload") {
    if (!access.allowed) return jsonError(NEED_SUB, 403);
    return access.canUploadPrivate ? user : jsonError(TRIAL_NO_PRIVATE, 403);
  }
  return access.allowed || access.kind === "expired" ? user : jsonError(NEED_SUB, 403);
}

export const incomingKey = (userId: string) => `lib/incoming/${userId}/${randomUUID()}.zip`;
const versionKey = (ownerUserId: string | null, templateId: string, versionId: string) =>
  ownerUserId ? `lib/u/${ownerUserId}/${templateId}/${versionId}.zip` : `lib/shared/${templateId}/${versionId}.zip`;

/** Upload time as a version, for skills that do not name one: yyyyMMdd-HHmm, Vietnam time. */
export function stampVersion(now = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}`;
}

/** Negative when a < b. Numeric parts compare as numbers (1.10.0 > 1.9.0). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/);
  const pb = b.split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "";
    const y = pb[i] ?? "";
    const d = /^\d+$/.test(x) && /^\d+$/.test(y) ? Number(x) - Number(y) : x.localeCompare(y);
    if (d) return d;
  }
  return 0;
}

async function sha256Of(key: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of objectStream(key)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

export type ConfirmResult = { ok: true; templateId: string; versionId: string; version: string; warning?: string } | { ok: false; status: number; error: string };

/** Checks an uploaded zip and files it as a new version of its template (made current). The incoming zip is always removed. */
export async function confirmUpload(user: User, scope: Scope, key: string): Promise<ConfirmResult> {
  if (!key.startsWith(`lib/incoming/${user.id}/`)) return { ok: false, status: 404, error: "Không tìm thấy" };
  const head = await headObject(key);
  if (!head) return { ok: false, status: 400, error: "Chưa thấy file zip trên kho" };
  const reject = async (error: string): Promise<ConfirmResult> => {
    await deleteObject(key).catch(() => {});
    return { ok: false, status: 400, error };
  };
  if (head.size > ZIP_MAX_BYTES) return reject("Zip quá 200 MB");
  const check = await inspectSkillZip(key, head.size);
  if (!check.ok) return reject(check.error);

  const ownerUserId = scope === "mine" ? user.id : null;
  const slug = check.info.id;
  const version = check.info.version || stampVersion();
  let template = await db.template.findFirst({ where: { ownerUserId, slug }, include: { versions: { select: { id: true, version: true } } } });
  if (template?.versions.some((v) => v.version === version)) return reject("Phiên bản này đã có, hãy tăng version");
  template ??= await db.template.create({ data: { ownerUserId, slug }, include: { versions: { select: { id: true, version: true } } } });
  const current = template.versions.find((v) => v.id === template.currentVersionId);

  const versionId = randomUUID();
  const finalKey = versionKey(ownerUserId, template.id, versionId);
  await copyObject(key, finalKey);
  await deleteObject(key).catch(() => {});
  const info: TemplateInfo = { ...check.info, version };
  await db.templateVersion.create({
    data: { id: versionId, templateId: template.id, version, key: finalKey, sha256: await sha256Of(finalKey), size: head.size, info, requirements: check.requirements, rootDir: check.rootDir },
  });
  await db.template.update({ where: { id: template.id }, data: { currentVersionId: versionId } });
  const warning = current && compareVersions(version, current.version) < 0 ? "Phiên bản thấp hơn bản đang dùng" : undefined;
  return { ok: true, templateId: template.id, versionId, version, ...(warning ? { warning } : {}) };
}

const infoOf = (v: TemplateVersion) => TemplateInfoSchema.parse(v.info);

export type TemplateRow = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  input: TemplateInfo["input"];
  requirements: string[];
  enabled: boolean;
  current: { id: string; version: string } | null;
  versions: { id: string; version: string; createdAt: string }[];
  mine: boolean;
};

function toRow(t: Template & { versions: TemplateVersion[] }, userId: string): TemplateRow {
  const cur = t.versions.find((v) => v.id === t.currentVersionId) ?? null;
  const info = cur ? infoOf(cur) : null;
  return {
    id: t.id,
    slug: t.slug,
    name: info?.name ?? t.slug,
    subtitle: info?.subtitle ?? "",
    input: info?.input ?? "script",
    requirements: cur?.requirements ?? [],
    enabled: t.enabled,
    current: cur ? { id: cur.id, version: cur.version } : null,
    versions: [...t.versions].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((v) => ({ id: v.id, version: v.version, createdAt: v.createdAt.toISOString() })),
    mine: t.ownerUserId === userId,
  };
}

export async function listScope(user: User, scope: Scope): Promise<TemplateRow[]> {
  const rows = await db.template.findMany({ where: { ownerUserId: scope === "mine" ? user.id : null }, include: { versions: true }, orderBy: { createdAt: "asc" } });
  return rows.map((t) => toRow(t, user.id));
}

/** A template this user may change: their own (even after their subscription ends), or a shared one for an admin. */
export async function editableTemplate(user: User, id: string) {
  const t = await db.template.findUnique({ where: { id }, include: { versions: true } });
  if (!t) return null;
  if (t.ownerUserId === null) return isAdmin(user) ? t : null;
  return t.ownerUserId === user.id ? t : null;
}

export type UsableTemplate = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  input: TemplateInfo["input"];
  requirements: string[];
  version: string;
  mine: boolean;
};

/** Enabled shared templates plus the user's own enabled ones, each with a current version. */
export async function listUsableTemplates(userId: string): Promise<UsableTemplate[]> {
  const rows = await db.template.findMany({
    where: { enabled: true, currentVersionId: { not: null }, OR: [{ ownerUserId: null }, { ownerUserId: userId }] },
    include: { versions: true },
    orderBy: { createdAt: "asc" },
  });
  return rows.flatMap((t) => {
    const cur = t.versions.find((v) => v.id === t.currentVersionId);
    if (!cur) return [];
    const info = infoOf(cur);
    return [{ id: t.id, slug: t.slug, name: info.name, subtitle: info.subtitle, input: info.input, requirements: cur.requirements, version: cur.version, mine: t.ownerUserId === userId, order: info.order }];
  })
    .sort((a, b) => Number(b.mine) - Number(a.mine) || a.order - b.order || a.name.localeCompare(b.name))
    .map((t) => ({ id: t.id, slug: t.slug, name: t.name, subtitle: t.subtitle, input: t.input, requirements: t.requirements, version: t.version, mine: t.mine }));
}
