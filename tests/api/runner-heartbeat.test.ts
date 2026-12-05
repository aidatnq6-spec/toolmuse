import { describe, it, expect, beforeEach } from "vitest";
import { GET as getRunners, POST as createToken } from "@/app/api/runners/route";
import { POST as heartbeat } from "@/app/api/runner/heartbeat/route";
import { PUT as setHidden } from "@/app/api/runners/templates/[templateId]/route";
import { POST as sendBuild } from "@/app/api/builds/route";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { bearer, concept02, machine } from "../helpers/build";

beforeEach(resetDb);

const userReq = (cookie: string, method = "GET") => new Request("http://localhost/x", { method, headers: { cookie } });
const beat = (token: string | null, body: unknown) => heartbeat(bearer(token, body));
const newToken = async (cookie: string) => ((await (await createToken(userReq(cookie, "POST"))).json()) as { token: string }).token;
const okBody = { name: "MAY-DUNG", machine, templates: [concept02] };

describe("runner tokens", () => {
  it("shows the token once and stores only its hash; a new token replaces the old one", async () => {
    const { user, cookie } = await authedUser();
    const first = await newToken(cookie);
    expect(first).toMatch(/^mr_[A-Za-z0-9_-]{43}$/);
    const row = await db.runner.findUniqueOrThrow({ where: { userId: user.id } });
    expect(row.tokenHash).not.toContain(first);
    expect(JSON.stringify(row)).not.toContain(first);

    const second = await newToken(cookie);
    expect(await db.runner.count()).toBe(1);
    expect((await beat(first, okBody)).status).toBe(401);
    expect((await beat(second, okBody)).status).toBe(200);
  });

  it("needs a logged-in user", async () => {
    expect((await createToken(userReq("", "POST"))).status).toBe(401);
    expect((await getRunners(userReq(""))).status).toBe(401);
  });
});

describe("POST /api/runner/heartbeat", () => {
  it("refuses a missing or wrong token, and a bad body", async () => {
    const { cookie } = await authedUser();
    const token = await newToken(cookie);
    expect((await beat(null, okBody)).status).toBe(401);
    expect((await beat("mr_wrong", okBody)).status).toBe(401);
    expect((await beat(token, { ...okBody, templates: [{ id: "x" }] })).status).toBe(400);
  });

  it("stores the catalog and machine; the user sees the runner online", async () => {
    const { cookie } = await authedUser();
    const token = await newToken(cookie);
    expect((await getRunners(userReq(cookie))).status).toBe(200);
    expect((await beat(token, okBody)).status).toBe(200);
    const { runner } = await (await getRunners(userReq(cookie))).json();
    expect(runner).toMatchObject({ name: "MAY-DUNG", online: true, machine, templates: [{ ...concept02, hidden: false }] });
  });

  it("is offline after 90 s of silence", async () => {
    const { user, cookie } = await authedUser();
    const token = await newToken(cookie);
    await beat(token, okBody);
    await db.runner.update({ where: { userId: user.id }, data: { lastSeenAt: new Date(Date.now() - 91_000) } });
    expect((await (await getRunners(userReq(cookie))).json()).runner.online).toBe(false);
  });

  it("answers runner: null before any token", async () => {
    const { cookie } = await authedUser();
    expect(await (await getRunners(userReq(cookie))).json()).toEqual({ runner: null });
  });

  it("on startup fails this runner's running builds, and nobody else's", async () => {
    const a = await authedUser();
    const b = await authedUser("c@d.vn");
    const tokenA = await newToken(a.cookie);
    await newToken(b.cookie);
    const runnerA = await db.runner.findUniqueOrThrow({ where: { userId: a.user.id } });
    const runnerB = await db.runner.findUniqueOrThrow({ where: { userId: b.user.id } });
    const build = async (userId: string, runnerId: string) => {
      const p = await db.project.create({ data: { userId, title: "P", config: {} } });
      return db.build.create({ data: { userId, projectId: p.id, runnerId, templateId: concept02.id, templateName: concept02.name, input: {}, status: "running" } });
    };
    const mine = await build(a.user.id, runnerA.id);
    const theirs = await build(b.user.id, runnerB.id);

    expect((await beat(tokenA, { ...okBody, startup: true })).status).toBe(200);
    const after = await db.build.findUniqueOrThrow({ where: { id: mine.id } });
    expect(after.status).toBe("failed");
    expect(after.error).toBe("Máy dựng khởi động lại giữa chừng, vui lòng gửi lại");
    expect(after.finishedAt).not.toBeNull();
    expect((await db.build.findUniqueOrThrow({ where: { id: theirs.id } })).status).toBe("running");
  });
});

describe("PUT /api/runners/templates/[id]", () => {
  const hide = (cookie: string, id: string, hidden: boolean) =>
    setHidden(new Request("http://localhost/x", { method: "PUT", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ hidden }) }), ctx({ templateId: id }));

  it("hides a template from the list and from sending, and shows it again", async () => {
    const { user, cookie } = await authedUser();
    const token = await newToken(cookie);
    await beat(token, okBody);
    expect(await (await hide(cookie, concept02.id, true)).json()).toEqual({ hidden: true });
    await hide(cookie, concept02.id, true);
    expect((await db.runner.findUniqueOrThrow({ where: { userId: user.id } })).hiddenTemplates).toEqual([concept02.id]);
    expect((await (await getRunners(userReq(cookie))).json()).runner.templates[0].hidden).toBe(true);
    const send = await sendBuild(new Request("http://localhost/x", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ templateId: concept02.id, folder: "E:/x" }) }));
    expect(send.status).toBe(400);

    await hide(cookie, concept02.id, false);
    expect((await (await getRunners(userReq(cookie))).json()).runner.templates[0].hidden).toBe(false);
  });

  it("answers 404 without a runner", async () => {
    const { cookie } = await authedUser();
    expect((await hide(cookie, concept02.id, true)).status).toBe(404);
  });
});
