import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST as sendBuild } from "@/app/api/builds/route";
import { POST as claim } from "@/app/api/runner/claim/route";
import { POST as result } from "@/app/api/runner/builds/[buildId]/result/route";
import { GET as buildStatus } from "@/app/api/projects/[id]/build/route";
import { db } from "@/lib/db";
import { newRunnerToken } from "@/lib/build/runner-auth";
import { getBuildView } from "@/lib/build/status";
import { getObject } from "@/lib/storage";
import { createKit } from "@/lib/brand/kits";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { animation02, bearer, concept02 } from "../helpers/build";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(() => stop());
beforeEach(resetDb);

const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(32)]);

async function setup(opts: { hidden?: string[] } = {}) {
  const { user, cookie } = await authedUser();
  const { token, hash } = newRunnerToken();
  const runner = await db.runner.create({
    data: { userId: user.id, tokenHash: hash, templates: [concept02, animation02], hiddenTemplates: opts.hidden ?? [], lastSeenAt: new Date() },
  });
  return { user, cookie, token, runner };
}
const send = (cookie: string, body: unknown) =>
  sendBuild(new Request("http://localhost/x", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) }));
const upload = (token: string, id: string, file: File) => {
  const form = new FormData();
  form.set("video", file);
  return result(new Request("http://localhost/x", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form }), ctx({ buildId: id }));
};
const mp4File = () => new File([new Uint8Array(mp4)], "v1.mp4", { type: "video/mp4" });

describe("POST /api/builds", () => {
  it("creates a project and a waiting build for a footage template", async () => {
    const { user, cookie } = await setup();
    const res = await send(cookie, { templateId: concept02.id, folder: "E:\\DEMO 03", note: "nhạc nhẹ" });
    expect(res.status).toBe(200);
    const { projectId } = await res.json();
    const p = await db.project.findUniqueOrThrow({ where: { id: projectId }, include: { builds: true } });
    expect(p).toMatchObject({ userId: user.id, buildTemplateId: concept02.id, status: "rendering" });
    expect(p.title.startsWith(`${concept02.name} · `)).toBe(true);
    expect(p.builds).toHaveLength(1);
    expect(p.builds[0]).toMatchObject({ status: "queued", templateId: concept02.id, templateName: concept02.name, input: { folder: "E:\\DEMO 03", note: "nhạc nhẹ" } });
  });

  it("stores the chosen kit on the project (default when omitted, none with null); another user's kit is a 404", async () => {
    const { user, cookie } = await setup();
    const other = await authedUser("o@x.vn");
    const input = { primary: "#112233", accent: "#F9B800", text: "#FFFFFF", headingFont: "bundled:lexend", bodyFont: "bundled:be-vietnam-pro" };
    const k1 = await createKit(user.id, { ...input, name: "Một" });
    const k2 = await createKit(user.id, { ...input, name: "Hai" });
    const theirs = await createKit(other.user.id, { ...input, name: "Của người khác" });
    const kitOf = async (body: object) => {
      const res = await send(cookie, { templateId: concept02.id, folder: "E:/x", ...body });
      expect(res.status).toBe(200);
      return (await db.project.findUniqueOrThrow({ where: { id: (await res.json()).projectId } })).brandKitId;
    };
    expect(await kitOf({})).toBe(k1.id);
    expect(await kitOf({ brandKitId: k2.id })).toBe(k2.id);
    expect(await kitOf({ brandKitId: null })).toBeNull();
    const res = await send(cookie, { templateId: concept02.id, folder: "E:/x", brandKitId: theirs.id });
    expect([res.status, (await res.json()).error]).toEqual([404, "Không tìm thấy thương hiệu"]);
  });

  it("refuses a hidden, unknown or missing template, and missing input", async () => {
    const { cookie } = await setup({ hidden: [concept02.id] });
    const err = async (body: unknown) => {
      const res = await send(cookie, body);
      return [res.status, (await res.json()).error];
    };
    expect(await err({ templateId: concept02.id, folder: "E:\\x" })).toEqual([400, "Mẫu không còn trên máy dựng"]);
    expect(await err({ templateId: "khong-co", folder: "E:\\x" })).toEqual([400, "Mẫu không còn trên máy dựng"]);
    expect(await err({ templateId: animation02.id })).toEqual([400, "Nhập kịch bản hoặc chủ đề"]);
    expect(await db.project.count()).toBe(0);
  });

  it("needs a folder for footage templates, and a connected machine", async () => {
    const a = await setup();
    const res = await send(a.cookie, { templateId: concept02.id, script: "kịch bản" });
    expect([res.status, (await res.json()).error]).toEqual([400, "Nhập đường dẫn thư mục cảnh quay"]);
    const b = await authedUser("c@d.vn");
    const res2 = await send(b.cookie, { templateId: concept02.id, folder: "E:\\x" });
    expect([res2.status, (await res2.json()).error]).toEqual([400, "Chưa kết nối máy dựng"]);
  });
});

describe("POST /api/runner/builds/[id]/result", () => {
  it("stores the video as a finished render waiting for review", async () => {
    const a = await setup();
    const { projectId } = await (await send(a.cookie, { templateId: concept02.id, folder: "E:\\DEMO 03" })).json();
    const { build } = await (await claim(bearer(a.token))).json();
    expect((await upload(a.token, build.id, mp4File())).status).toBe(200);

    const row = await db.build.findUniqueOrThrow({ where: { id: build.id } });
    expect(row.status).toBe("done");
    expect(row.finishedAt).not.toBeNull();
    const render = await db.render.findUniqueOrThrow({ where: { id: row.renderId! } });
    expect(render).toMatchObject({ projectId, status: "done", progress: 100, reviewStatus: "pending", settings: { buildId: build.id, templateId: concept02.id } });
    expect(render.outputKey).toMatch(new RegExp(`^u/${a.user.id}/p/${projectId}/builds/${build.id}/[0-9a-f-]{36}\\.mp4$`));
    expect((await getObject(render.outputKey!)).equals(mp4)).toBe(true);
    expect(await db.job.findMany({ where: { type: "render_sheet" } })).toMatchObject([{ renderId: render.id, projectId, userId: a.user.id, status: "queued" }]);
    expect((await db.project.findUniqueOrThrow({ where: { id: projectId } })).status).toBe("done");

    const view = await getBuildView(a.user.id, projectId);
    expect(view!.build.status).toBe("done");
    expect(view!.render!.videoUrl).toBeTruthy();
    expect(view!.render!.review.status).toBe("pending");
  });

  it("only takes MP4, only for this machine's running build", async () => {
    const a = await setup();
    const { projectId } = await (await send(a.cookie, { templateId: concept02.id, folder: "E:\\x" })).json();
    const queued = await db.build.findFirstOrThrow({ where: { projectId } });
    expect((await upload(a.token, queued.id, mp4File())).status).toBe(404); // not claimed yet
    const { build } = await (await claim(bearer(a.token))).json();
    const res = await upload(a.token, build.id, new File(["hi"], "a.txt", { type: "text/plain" }));
    expect([res.status, (await res.json()).error]).toEqual([400, "Chỉ nhận video MP4"]);
  });
});

describe("build status for the project page", () => {
  it("shows the last 30 log lines and flags a machine that went silent", async () => {
    const a = await setup();
    const { projectId } = await (await send(a.cookie, { templateId: concept02.id, folder: "E:\\x" })).json();
    await claim(bearer(a.token));
    await db.build.updateMany({ data: { log: Array.from({ length: 40 }, (_, i) => `l${i}`), step: "Cắt lời" } });
    let view = await getBuildView(a.user.id, projectId);
    expect(view!.build).toMatchObject({ status: "running", step: "Cắt lời", runnerLost: false, templateName: concept02.name });
    expect(view!.build.log).toHaveLength(30);
    expect(view!.build.log[0]).toBe("l10");
    expect(view!.runnerOnline).toBe(true);

    await db.runner.update({ where: { id: a.runner.id }, data: { lastSeenAt: new Date(Date.now() - 6 * 60_000) } });
    view = await getBuildView(a.user.id, projectId);
    expect(view!.build.runnerLost).toBe(true);
    expect(view!.runnerOnline).toBe(false);

    const res = await buildStatus(new Request("http://localhost/x", { headers: { cookie: a.cookie } }), ctx({ id: projectId }));
    expect((await res.json()).build.status).toBe("running");
    const other = await authedUser("c@d.vn");
    expect((await buildStatus(new Request("http://localhost/x", { headers: { cookie: other.cookie } }), ctx({ id: projectId }))).status).toBe(404);
  });
});
