import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { headObject } from "@/lib/storage";
import { getBuildView } from "@/lib/build/status";
import { userAttention } from "@/lib/admin/office";
import { confirmVideo, listTemplates, reportError, reportProgress, startBuild, videoUploadUrl } from "@/lib/mcp/tools";
import { createKit } from "@/lib/brand/kits";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { member } from "../helpers/billing";
import { startFakeS3 } from "../helpers/s3";
import { conceptZip, uploadZip } from "../helpers/library";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(() => stop());
beforeEach(resetDb);

const BASE = "http://muse.local";
async function world() {
  const boss = await authedUser("boss@muse.vn");
  const a = await member("thu@muse.vn");
  const b = await member("khach@muse.vn");
  await uploadZip(boss.cookie, "shared", await conceptZip());
  await uploadZip(a.cookie, "mine", await conceptZip({ id: "rieng-a", name: "Riêng A", starter_prompt: "/rieng-a Viết kịch bản:" }));
  await uploadZip(b.cookie, "mine", await conceptZip({ id: "rieng-b", name: "Riêng B" }));
  return { a: a.user, b: b.user };
}
const data = <T>(r: { ok: boolean }) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return (r as unknown as { data: T }).data;
};
type Started = { viec: string; du_an_url: string; mau: { ten: string; phien_ban: string; sha256: string; link_tai: string }; thu_muc_cache: string; lenh_mo_dau: string; may_can: string[] };

describe("MCP tools", () => {
  it("list shared templates and my own, never someone else's", async () => {
    const { a } = await world();
    const { mau } = data<{ mau: { slug: string; mine: boolean }[] }>(await listTemplates(a, BASE));
    expect(mau.map((t) => t.slug).sort()).toEqual(["concept-02-lam-phat-long", "rieng-a"]);
  });

  it("refuse to start a build from someone else's or a switched-off template", async () => {
    const { a } = await world();
    expect(await startBuild(a, { mau: "rieng-b", kich_ban: "x" }, BASE)).toEqual({ ok: false, error: "Không tìm thấy mẫu" });
    await db.template.updateMany({ where: { slug: "concept-02-lam-phat-long" }, data: { enabled: false } });
    expect(await startBuild(a, { mau: "concept-02-lam-phat-long", thu_muc: "E:/x" }, BASE)).toEqual({ ok: false, error: "Không tìm thấy mẫu" });
    expect(await db.build.count()).toBe(0);
  });

  it("ask for the input the template needs", async () => {
    const { a } = await world();
    expect(await startBuild(a, { mau: "concept-02-lam-phat-long" }, BASE)).toEqual({ ok: false, error: "Mẫu này cần đường dẫn thư mục cảnh quay" });
  });

  it("run a whole build: start, progress, upload, confirm → waiting for review", async () => {
    const { a } = await world();
    const s = data<Started>(await startBuild(a, { mau: "concept-02-lam-phat-long", thu_muc: "E:\Quay\Khach-A", ghi_chu: "nhạc nhẹ" }, BASE));
    expect(s.mau).toMatchObject({ ten: "Concept 02 · Lâm Phát Long", phien_ban: "1.6.0" });
    expect(s.thu_muc_cache).toBe("~/muse-mau/concept-02-lam-phat-long/1.6.0");
    expect(s.lenh_mo_dau.startsWith("/")).toBe(false);
    expect(s.lenh_mo_dau).toContain("E:\Quay\Khach-A");
    expect(s.lenh_mo_dau).toContain("Ghi chú của người dùng: nhạc nhẹ");
    expect(s.may_can).toEqual(["Card NVIDIA", "Python 3.11 + numpy, opencv-python"]);
    const zip = await fetch(s.mau.link_tai);
    expect(zip.ok).toBe(true);
    const build = await db.build.findUniqueOrThrow({ where: { id: s.viec } });
    expect(build).toMatchObject({ source: "mcp", status: "running", templateVersion: "1.6.0", userId: a.id });
    expect(s.du_an_url).toBe(`${BASE}/du-an/${build.projectId}`);

    expect(data(await reportProgress(a, { viec: s.viec, buoc: "Cắt lời", nhat_ky: ["đọc take"] }))).toEqual({ dung: false });
    expect(await confirmVideo(a, { viec: s.viec }, BASE)).toEqual({ ok: false, error: "Chưa thấy video trên kho, hãy gửi lại rồi xác nhận" });
    expect(await videoUploadUrl(a, { viec: s.viec, kich_thuoc: 2 * 1024 ** 3 + 1 })).toEqual({ ok: false, error: "Video quá 2 GB" });
    const { link_gui } = data<{ link_gui: string }>(await videoUploadUrl(a, { viec: s.viec, kich_thuoc: 3 }));
    expect((await fetch(link_gui, { method: "PUT", headers: { "content-type": "video/mp4" }, body: new TextEncoder().encode("mp4") })).ok).toBe(true);
    expect(await confirmVideo(a, { viec: s.viec }, BASE)).toEqual({ ok: true, data: { du_an_url: s.du_an_url } });

    expect(await db.job.findMany({ where: { type: "render_sheet" } })).toMatchObject([{ renderId: (await db.render.findFirstOrThrow({ where: { projectId: build.projectId } })).id, userId: a.id, status: "queued" }]);
    const view = await getBuildView(a.id, build.projectId);
    expect(view?.build).toMatchObject({ status: "done", step: "Cắt lời" });
    expect(view?.render?.review.status).toBe("pending");
    expect((await userAttention(a.id)).map((i) => [i.projectId, i.kind])).toEqual([[build.projectId, "review"]]);
  });

  it("bat_dau_dung sends the default kit, none with 'khong', and refuses an unknown name listing kits", async () => {
    const { a } = await world();
    const kit = { primary: "#112233", accent: "#F9B800", text: "#FFFFFF", headingFont: "bundled:lexend", bodyFont: "bundled:be-vietnam-pro" };
    await createKit(a.id, { ...kit, name: "Chú Nâu" });
    const second = await createKit(a.id, { ...kit, name: "Khác" });
    type Brand = { ten: string; mau_nhan: string; font_tieu_de: { ten: string; link: string }; logo: string | null } | null;
    const start = async (extra: object) => data<Started & { thuong_hieu: Brand }>(await startBuild(a, { mau: "rieng-a", kich_ban: "x", ...extra }, BASE));

    const def = await start({});
    expect(def.thuong_hieu).toMatchObject({ ten: "Chú Nâu", mau_nhan: "#F9B800", logo: null });
    expect(def.thuong_hieu!.font_tieu_de).toEqual({ ten: "Lexend", link: `${BASE}/api/brand/fonts/bundled/Lexend-Regular.ttf` });
    expect(def.lenh_mo_dau).toContain("Thương hiệu: Chú Nâu");
    expect(def.lenh_mo_dau).toContain("#F9B800");
    const proj = await db.build.findUniqueOrThrow({ where: { id: def.viec }, include: { project: true } });
    expect(proj.project.brandKitId).not.toBeNull();

    const byName = await start({ thuong_hieu: "Khác" });
    expect(byName.thuong_hieu?.ten).toBe("Khác");
    expect((await start({ thuong_hieu: second.id })).thuong_hieu?.ten).toBe("Khác");

    const none = await start({ thuong_hieu: "khong" });
    expect(none.thuong_hieu).toBeNull();
    expect(none.lenh_mo_dau).not.toContain("Thương hiệu:");
    expect((await db.build.findUniqueOrThrow({ where: { id: none.viec }, include: { project: true } })).project.brandKitId).toBeNull();

    expect(await startBuild(a, { mau: "rieng-a", kich_ban: "x", thuong_hieu: "Không có" }, BASE)).toEqual({
      ok: false,
      error: "Không tìm thấy thương hiệu. Bạn có: Chú Nâu, Khác",
    });
  });

  it("bat_dau_dung without any kit answers thuong_hieu null and refuses a named kit", async () => {
    const { a } = await world();
    const s = data<Started & { thuong_hieu: unknown }>(await startBuild(a, { mau: "rieng-a", kich_ban: "x" }, BASE));
    expect(s.thuong_hieu).toBeNull();
    const r = await startBuild(a, { mau: "rieng-a", kich_ban: "x", thuong_hieu: "X" }, BASE);
    expect(r).toEqual({ ok: false, error: "Không tìm thấy thương hiệu. Bạn chưa có thương hiệu nào" });
  });

  it("drop the earlier upload when Claude asks for a new link", async () => {
    const { a } = await world();
    const s = data<Started>(await startBuild(a, { mau: "rieng-a", kich_ban: "x" }, BASE));
    const first = data<{ link_gui: string }>(await videoUploadUrl(a, { viec: s.viec, kich_thuoc: 3 }));
    await fetch(first.link_gui, { method: "PUT", headers: { "content-type": "video/mp4" }, body: new TextEncoder().encode("mp4") });
    const firstKey = (await db.build.findUniqueOrThrow({ where: { id: s.viec } })).pendingVideoKey!;
    expect(await headObject(firstKey)).not.toBeNull();
    data(await videoUploadUrl(a, { viec: s.viec, kich_thuoc: 3 }));
    expect(await headObject(firstKey)).toBeNull();
  });

  it("an expired user cannot start a build, and is told where to renew", async () => {
    const { a } = await world();
    await db.entitlement.updateMany({ where: { userId: a.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    expect(await startBuild(a, { mau: "rieng-a", kich_ban: "x" }, BASE)).toEqual({ ok: false, error: "Thuê bao Muse đã hết hạn. Gia hạn tại http://muse.local/cai-dat#thue-bao" });
    expect(data<{ het_han?: string }>(await listTemplates(a, BASE)).het_han).toBe("Thuê bao Muse đã hết hạn. Gia hạn tại http://muse.local/cai-dat#thue-bao");
    expect(await db.build.count()).toBe(0);
  });

  it("an expired user's running build can still finish", async () => {
    const { a } = await world();
    const s = data<Started>(await startBuild(a, { mau: "rieng-a", kich_ban: "x" }, BASE));
    await db.entitlement.updateMany({ where: { userId: a.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    expect(data(await reportProgress(a, { viec: s.viec, buoc: "Ghép" }))).toEqual({ dung: false });
    const { link_gui } = data<{ link_gui: string }>(await videoUploadUrl(a, { viec: s.viec, kich_thuoc: 3 }));
    await fetch(link_gui, { method: "PUT", headers: { "content-type": "video/mp4" }, body: new TextEncoder().encode("mp4") });
    expect((await confirmVideo(a, { viec: s.viec }, BASE)).ok).toBe(true);
  });

  it("tell Claude to stop after the user stopped the build, and refuse further work", async () => {
    const { a } = await world();
    const s = data<Started>(await startBuild(a, { mau: "rieng-a", kich_ban: "Sách giúp ngủ ngon" }, BASE));
    await db.build.update({ where: { id: s.viec }, data: { status: "cancelled" } });
    expect(data(await reportProgress(a, { viec: s.viec, buoc: "x" }))).toEqual({ dung: true });
    expect(await confirmVideo(a, { viec: s.viec }, BASE)).toEqual({ ok: false, error: "Việc dựng đã kết thúc" });
    expect(await videoUploadUrl(a, { viec: s.viec, kich_thuoc: 3 })).toEqual({ ok: false, error: "Việc dựng đã kết thúc" });
  });

  it("record the error and free the project", async () => {
    const { a } = await world();
    const s = data<Started>(await startBuild(a, { mau: "rieng-a", kich_ban: "x" }, BASE));
    expect((await reportError(a, { viec: s.viec, ly_do: "Thiếu font Montserrat" })).ok).toBe(true);
    const b = await db.build.findUniqueOrThrow({ where: { id: s.viec }, include: { project: true } });
    expect(b).toMatchObject({ status: "failed", error: "Thiếu font Montserrat" });
    expect(b.project.status).toBe("draft");
  });

  it("never touch another user's build", async () => {
    const { a, b } = await world();
    const s = data<Started>(await startBuild(a, { mau: "rieng-a", kich_ban: "x" }, BASE));
    expect(await reportProgress(b, { viec: s.viec, buoc: "x" })).toEqual({ ok: false, error: "Không tìm thấy việc dựng" });
    expect(await reportError(b, { viec: s.viec, ly_do: "x" })).toEqual({ ok: false, error: "Không tìm thấy việc dựng" });
  });
});
