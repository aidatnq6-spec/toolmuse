import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST as startUpload } from "@/app/api/library/uploads/route";
import { POST as confirmUpload } from "@/app/api/library/uploads/confirm/route";
import { GET as listTemplates } from "@/app/api/library/templates/route";
import { PATCH as patchTemplate, DELETE as deleteTemplate } from "@/app/api/library/templates/[id]/route";
import { GET as usableRoute } from "@/app/api/library/usable/route";
import { db } from "@/lib/db";
import { headObject, putObject } from "@/lib/storage";
import { listUsableTemplates } from "@/lib/library/templates";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { member } from "../helpers/billing";
import { startTrial } from "@/lib/billing/entitlements";
import { startFakeS3 } from "../helpers/s3";
import { conceptZip, json, uploadZip } from "../helpers/library";
import { makeUnsafeZip, skillMd } from "../helpers/zip";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(() => stop());
beforeEach(resetDb);

type Row = { id: string; slug: string; enabled: boolean; current: { id: string; version: string } | null; versions: { id: string; version: string }[]; mine: boolean };
const list = async (cookie: string, scope: "shared" | "mine") => {
  const res = await listTemplates(new Request(`http://localhost/api/library/templates?scope=${scope}`, { headers: { cookie } }));
  return { status: res.status, templates: res.ok ? ((await res.json()) as { templates: Row[] }).templates : [] };
};
const patch = (cookie: string, id: string, body: unknown) => patchTemplate(json(cookie, "PATCH", body), ctx({ id }));

describe("shared templates (admin)", () => {
  it("upload makes a version current; same version refused; newer one becomes current; roll back", async () => {
    const { cookie } = await authedUser("boss@muse.vn");
    const first = await uploadZip(cookie, "shared", await conceptZip());
    expect(first.status).toBe(200);
    const body = (await first.json()) as { templateId: string; version: string };
    expect(body.version).toBe("1.6.0");
    expect(await db.template.count()).toBe(1);
    const v1 = await db.templateVersion.findFirstOrThrow();
    expect(v1.key).toBe(`lib/shared/${body.templateId}/${v1.id}.zip`);
    expect(await headObject(v1.key)).not.toBeNull();
    expect(v1.sha256).toMatch(/^[0-9a-f]{64}$/);

    const again = await uploadZip(cookie, "shared", await conceptZip());
    expect(again.status).toBe(400);
    expect(await again.json()).toEqual({ error: "Phiên bản này đã có, hãy tăng version" });

    expect((await uploadZip(cookie, "shared", await conceptZip({ version: "1.7.0" }))).status).toBe(200);
    let rows = (await list(cookie, "shared")).templates;
    expect(rows).toHaveLength(1);
    expect(rows[0].current?.version).toBe("1.7.0");
    expect(rows[0].versions.map((v) => v.version).sort()).toEqual(["1.6.0", "1.7.0"]);

    const older = await uploadZip(cookie, "shared", await conceptZip({ version: "1.5.0" }));
    expect(await older.json()).toMatchObject({ version: "1.5.0", warning: "Phiên bản thấp hơn bản đang dùng" });

    expect((await patch(cookie, rows[0].id, { currentVersionId: v1.id })).status).toBe(200);
    rows = (await list(cookie, "shared")).templates;
    expect(rows[0].current?.version).toBe("1.6.0");
  });

  it("is admin-only: others get 404 on shared uploads and lists", async () => {
    const { cookie } = await member("thu@muse.vn");
    expect((await startUpload(json(cookie, "POST", { scope: "shared", size: 10 }))).status).toBe(404);
    expect((await list(cookie, "shared")).status).toBe(404);
  });

  it("refuses an unsafe zip and removes it from storage", async () => {
    const { cookie } = await authedUser("boss@muse.vn");
    const start = await startUpload(json(cookie, "POST", { scope: "shared", size: 10 }));
    const { key, uploadUrl } = (await start.json()) as { key: string; uploadUrl: string };
    const zip = await makeUnsafeZip({ "SKILL.md": skillMd(), "qq/x": "x" }, [["qq/x", "../x"]]);
    await fetch(uploadUrl, { method: "PUT", headers: { "content-type": "application/zip" }, body: new Uint8Array(zip) });
    const res = await confirmUpload(json(cookie, "POST", { scope: "shared", key }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Zip có đường dẫn không an toàn: ../x" });
    expect(await headObject(key)).toBeNull();
    expect(await db.template.count()).toBe(0);
  });

  it("needs the zip's size up front and refuses one over 200 MB before signing", async () => {
    const { cookie } = await authedUser("boss@muse.vn");
    expect((await startUpload(json(cookie, "POST", { scope: "shared" }))).status).toBe(400);
    const big = await startUpload(json(cookie, "POST", { scope: "shared", size: 200 * 1024 * 1024 + 1 }));
    expect(big.status).toBe(400);
    expect(await big.json()).toEqual({ error: "Zip quá 200 MB" });
  });

  it("says so when the zip never arrived", async () => {
    const { cookie } = await authedUser("boss@muse.vn");
    const { key } = (await (await startUpload(json(cookie, "POST", { scope: "shared", size: 10 }))).json()) as { key: string };
    const res = await confirmUpload(json(cookie, "POST", { scope: "shared", key }));
    expect(await res.json()).toEqual({ error: "Chưa thấy file zip trên kho" });
  });
});

describe("my templates", () => {
  it("are private to their owner", async () => {
    const a = await member("thu@muse.vn");
    const b = await member("khach@muse.vn");
    expect((await uploadZip(a.cookie, "mine", await conceptZip())).status).toBe(200);
    const mine = (await list(a.cookie, "mine")).templates;
    expect(mine).toHaveLength(1);
    expect(mine[0].mine).toBe(true);
    expect((await list(b.cookie, "mine")).templates).toEqual([]);
    expect((await patch(b.cookie, mine[0].id, { enabled: false })).status).toBe(404);
    expect((await deleteTemplate(json(b.cookie, "DELETE"), ctx({ id: mine[0].id }))).status).toBe(404);
  });

  it("can be deleted with their zips; shared ones only switched off", async () => {
    const a = await member("thu@muse.vn");
    await uploadZip(a.cookie, "mine", await conceptZip());
    const t = await db.template.findFirstOrThrow({ include: { versions: true } });
    expect((await deleteTemplate(json(a.cookie, "DELETE"), ctx({ id: t.id }))).status).toBe(200);
    expect(await db.template.count()).toBe(0);
    expect(await headObject(t.versions[0].key)).toBeNull();

    const boss = await authedUser("boss@muse.vn");
    await uploadZip(boss.cookie, "shared", await conceptZip());
    const shared = await db.template.findFirstOrThrow();
    expect((await deleteTemplate(json(boss.cookie, "DELETE"), ctx({ id: shared.id }))).status).toBe(404);
    expect((await patch(boss.cookie, shared.id, { enabled: false })).status).toBe(200);
  });

  it("are closed to people not on the list, and nobody confirms another user's upload", async () => {
    const la = await authedUser("la@muse.vn");
    const res = await startUpload(json(la.cookie, "POST", { scope: "mine", size: 10 }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Cần thuê bao Muse để dùng tính năng này" });
    expect((await list(la.cookie, "mine")).status).toBe(403);

    const a = await member("thu@muse.vn");
    const b = await member("khach@muse.vn");
    const { key } = (await (await startUpload(json(a.cookie, "POST", { scope: "mine", size: 10 }))).json()) as { key: string };
    await putObject(key, await conceptZip(), "application/zip");
    expect((await confirmUpload(json(b.cookie, "POST", { scope: "mine", key }))).status).toBe(404);
  });
});

describe("listUsableTemplates", () => {
  it("has enabled shared templates and my own, never someone else's", async () => {
    const boss = await authedUser("boss@muse.vn");
    const a = await member("thu@muse.vn");
    const b = await member("khach@muse.vn");
    await uploadZip(boss.cookie, "shared", await conceptZip());
    await uploadZip(boss.cookie, "shared", await conceptZip({ id: "concept-03", name: "Concept 03" }));
    await uploadZip(b.cookie, "mine", await conceptZip({ id: "rieng-cua-b", name: "Riêng B" }));
    await uploadZip(a.cookie, "mine", await conceptZip({ id: "rieng-cua-a", name: "Riêng A" }));
    const off = await db.template.findFirstOrThrow({ where: { slug: "concept-03" } });
    await patch(boss.cookie, off.id, { enabled: false });
    const usable = await listUsableTemplates(a.user.id);
    expect(usable.map((t) => [t.slug, t.mine]).sort()).toEqual([["concept-02-lam-phat-long", false], ["rieng-cua-a", true]]);
    expect(usable[0]).toMatchObject({ version: "1.6.0", requirements: ["Card NVIDIA", "Python 3.11 + numpy, opencv-python"] });
  });
});

describe("GET /api/library/usable", () => {
  const usable = (cookie: string) => usableRoute(new Request("http://localhost/api/library/usable", { headers: { cookie } }));

  it("is closed to people not on the list", async () => {
    const { cookie } = await authedUser("la@muse.vn");
    const res = await usable(cookie);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Cần thuê bao Muse để dùng tính năng này" });
  });

  it("lists shared templates and my own", async () => {
    const boss = await authedUser("boss@muse.vn");
    const a = await member("thu@muse.vn");
    await uploadZip(boss.cookie, "shared", await conceptZip());
    await uploadZip(a.cookie, "mine", await conceptZip({ id: "rieng-cua-a", name: "Riêng A", starter_prompt: "/rieng-cua-a với kịch bản:" }));
    const res = await usable(a.cookie);
    expect(res.status).toBe(200);
    const { templates } = (await res.json()) as { templates: { slug: string; mine: boolean; input: string }[] };
    expect(templates.map((t) => [t.slug, t.mine, t.input])).toEqual([["rieng-cua-a", true, "script"], ["concept-02-lam-phat-long", false, "footage"]]);
  });
});

describe("subscription rules", () => {
  const usable = (cookie: string) => usableRoute(new Request("http://localhost/api/library/usable", { headers: { cookie } }));
  const expire = (userId: string) => db.entitlement.updateMany({ where: { userId }, data: { endsAt: new Date(Date.now() - 1000) } });

  it("a trial user can list but not upload private templates", async () => {
    const t = await authedUser("thu@muse.vn");
    await startTrial(t.user.id);
    const res = await uploadZip(t.cookie, "mine", await conceptZip());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Đang dùng thử: chưa tải được mẫu riêng. Mua gói để tải mẫu riêng." });
    expect((await list(t.cookie, "mine")).status).toBe(200);
  });

  it("an expired owner can still delete their template", async () => {
    const a = await member("thu@muse.vn");
    await uploadZip(a.cookie, "mine", await conceptZip());
    const t = await db.template.findFirstOrThrow();
    await expire(a.user.id);
    expect((await list(a.cookie, "mine")).templates).toHaveLength(1);
    expect((await deleteTemplate(json(a.cookie, "DELETE"), ctx({ id: t.id }))).status).toBe(200);
    expect(await db.template.count()).toBe(0);
  });

  it("usable says expired instead of refusing", async () => {
    const a = await member("thu@muse.vn");
    expect(await (await usable(a.cookie)).json()).toMatchObject({ expired: false });
    await expire(a.user.id);
    const res = await usable(a.cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ templates: [], expired: true });
  });
});
