import { describe, it, expect, beforeEach } from "vitest";
import { POST as claim } from "@/app/api/runner/claim/route";
import { POST as progress } from "@/app/api/runner/builds/[buildId]/progress/route";
import { POST as fail } from "@/app/api/runner/builds/[buildId]/fail/route";
import { POST as cancel } from "@/app/api/builds/[buildId]/cancel/route";
import { POST as heartbeat } from "@/app/api/runner/heartbeat/route";
import { db } from "@/lib/db";
import { getBuildView } from "@/lib/build/status";
import { newRunnerToken } from "@/lib/build/runner-auth";
import { createKit } from "@/lib/brand/kits";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { bearer, concept02, machine } from "../helpers/build";

beforeEach(resetDb);

async function setup(email = "a@b.vn") {
  const { user, cookie } = await authedUser(email);
  const { token, hash } = newRunnerToken();
  const runner = await db.runner.create({ data: { userId: user.id, tokenHash: hash, templates: [concept02], lastSeenAt: new Date() } });
  const queue = async (createdAt = new Date()) => {
    const p = await db.project.create({ data: { userId: user.id, title: "P", config: {}, status: "rendering", buildTemplateId: concept02.id } });
    return db.build.create({ data: { userId: user.id, projectId: p.id, templateId: concept02.id, templateName: concept02.name, input: { folder: "E:\DEMO 03" }, createdAt } });
  };
  return { user, cookie, token, runner, queue };
}
const claimAs = (token: string) => claim(bearer(token));
const progressAs = (token: string, id: string, body: unknown) => progress(bearer(token, body), ctx({ buildId: id }));
const failAs = (token: string, id: string, error: string) => fail(bearer(token, { error }), ctx({ buildId: id }));
const cancelAs = (cookie: string, id: string) => cancel(new Request("http://localhost/x", { method: "POST", headers: { cookie } }), ctx({ buildId: id }));

describe("POST /api/runner/claim", () => {
  it("hands out the user's oldest queued build, with the template's starter prompt", async () => {
    const a = await setup();
    const old = await a.queue(new Date(Date.now() - 60_000));
    await a.queue();
    const res = await claimAs(a.token);
    expect(res.status).toBe(200);
    const { build } = await res.json();
    expect(build).toEqual({ id: old.id, projectId: old.projectId, templateId: concept02.id, starterPrompt: concept02.starterPrompt, input: { folder: "E:\DEMO 03" }, brand: null });
    const row = await db.build.findUniqueOrThrow({ where: { id: old.id } });
    expect(row).toMatchObject({ status: "running", runnerId: a.runner.id });
    expect(row.startedAt).not.toBeNull();
  });

  it("carries the project's brand kit in the claim", async () => {
    const a = await setup();
    const q = await a.queue();
    const kit = await createKit(a.user.id, { name: "Chú Nâu", primary: "#112233", accent: "#F9B800", text: "#FFFFFF", headingFont: "bundled:lexend", bodyFont: "bundled:be-vietnam-pro" });
    await db.project.update({ where: { id: q.projectId }, data: { brandKitId: kit.id } });
    const { build } = await (await claimAs(a.token)).json();
    expect(build.brand).toMatchObject({ ten: "Chú Nâu", mau_nhan: "#F9B800", logo: null });
    expect(build.brand.font_tieu_de.link).toContain("/api/brand/fonts/bundled/Lexend-Regular.ttf");
  });

  it("never hands out another user's build; 204 when idle; 409 while busy", async () => {
    const a = await setup();
    const b = await setup("c@d.vn");
    await b.queue();
    expect((await claimAs(a.token)).status).toBe(204);
    await a.queue();
    await a.queue();
    expect((await claimAs(a.token)).status).toBe(200);
    expect((await claimAs(a.token)).status).toBe(409);
  });
});

describe("POST /api/runner/builds/[id]/progress", () => {
  it("appends the log, keeps the last 200 lines of at most 300 characters, and sets the step", async () => {
    const a = await setup();
    const q = await a.queue();
    await claimAs(a.token);
    const lines = Array.from({ length: 250 }, (_, i) => `dòng ${i + 1}`);
    const res = await progressAs(a.token, q.id, { step: "Cắt lời", log: lines });
    expect(await res.json()).toEqual({ cancel: false });
    await progressAs(a.token, q.id, { log: ["x".repeat(400)] });
    const row = await db.build.findUniqueOrThrow({ where: { id: q.id } });
    expect(row.step).toBe("Cắt lời");
    expect(row.log).toHaveLength(200);
    expect(row.log[0]).toBe("dòng 52");
    expect(row.log.at(-1)).toBe("x".repeat(300));
  });

  it("answers 404 for a build of another runner, one not running, or a deleted project", async () => {
    const a = await setup();
    const b = await setup("c@d.vn");
    const q = await a.queue();
    expect((await progressAs(a.token, q.id, { log: [] })).status).toBe(404); // still queued
    await claimAs(a.token);
    expect((await progressAs(b.token, q.id, { log: [] })).status).toBe(404);
    await db.project.delete({ where: { id: q.projectId } });
    expect((await progressAs(a.token, q.id, { log: [] })).status).toBe(404);
  });
});

describe("stopping a build", () => {
  it("running: the next progress says cancel, and the runner's fail makes it cancelled", async () => {
    const a = await setup();
    const q = await a.queue();
    await claimAs(a.token);
    expect((await cancelAs(a.cookie, q.id)).status).toBe(200);
    expect(await (await progressAs(a.token, q.id, { log: [] })).json()).toEqual({ cancel: true });
    expect((await failAs(a.token, q.id, "bị dừng")).status).toBe(200);
    const row = await db.build.findUniqueOrThrow({ where: { id: q.id } });
    expect(row).toMatchObject({ status: "cancelled", error: "Đã dừng theo yêu cầu" });
    expect(row.finishedAt).not.toBeNull();
  });

  it("queued: cancelled at once, and never claimed", async () => {
    const a = await setup();
    const q = await a.queue();
    expect((await cancelAs(a.cookie, q.id)).status).toBe(200);
    expect((await db.build.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("cancelled");
    expect((await claimAs(a.token)).status).toBe(204);
    expect((await cancelAs(a.cookie, q.id)).status).toBe(409);
  });

  it("only the owner can stop it", async () => {
    const a = await setup();
    const b = await setup("c@d.vn");
    const q = await a.queue();
    expect((await cancelAs(b.cookie, q.id)).status).toBe(404);
  });
});

describe("POST /api/runner/builds/[id]/fail", () => {
  it("records the error", async () => {
    const a = await setup();
    const q = await a.queue();
    await claimAs(a.token);
    expect((await failAs(a.token, q.id, "Thiếu thư mục")).status).toBe(200);
    expect(await db.build.findUniqueOrThrow({ where: { id: q.id } })).toMatchObject({ status: "failed", error: "Thiếu thư mục" });
    expect((await failAs(a.token, q.id, "lần hai")).status).toBe(404);
  });
});

describe("a build that ends always frees its project", () => {
  const projectOf = async (buildId: string) => (await db.project.findFirstOrThrow({ where: { builds: { some: { id: buildId } } } })).status;

  it("stopped while running", async () => {
    const a = await setup();
    const q = await a.queue();
    await claimAs(a.token);
    await cancelAs(a.cookie, q.id);
    await failAs(a.token, q.id, "bị dừng");
    expect(await projectOf(q.id)).toBe("draft");
  });

  it("failed because the runner restarted", async () => {
    const a = await setup();
    const q = await a.queue();
    await claimAs(a.token);
    await heartbeat(bearer(a.token, { name: "M", startup: true, machine, templates: [concept02] }));
    expect((await db.build.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("failed");
    expect(await projectOf(q.id)).toBe("draft");
  });

  it("stopped while the runner is lost: ends at once instead of waiting forever", async () => {
    const a = await setup();
    const q = await a.queue();
    await claimAs(a.token);
    await db.runner.update({ where: { id: a.runner.id }, data: { lastSeenAt: new Date(Date.now() - 6 * 60_000) } });
    expect((await cancelAs(a.cookie, q.id)).status).toBe(200);
    expect(await db.build.findUniqueOrThrow({ where: { id: q.id } })).toMatchObject({ status: "cancelled", error: "Đã dừng theo yêu cầu" });
    expect(await projectOf(q.id)).toBe("draft");
  });
});

describe("MCP builds", () => {
  const mcpBuild = async (userId: string, data: Record<string, unknown> = {}) => {
    const p = await db.project.create({ data: { userId, title: "P", config: {}, status: "rendering", buildTemplateId: "x" } });
    return db.build.create({ data: { userId, projectId: p.id, source: "mcp", templateId: "x", templateName: "X", input: {}, status: "running", startedAt: new Date(), lastReportAt: new Date(), ...data } });
  };

  it("stop at once when the user cancels (nothing for Muse to kill)", async () => {
    const { user, cookie } = await authedUser();
    const b = await mcpBuild(user.id);
    expect((await cancelAs(cookie, b.id)).status).toBe(200);
    expect(await db.build.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ status: "cancelled", error: "Đã dừng theo yêu cầu" });
    expect((await db.project.findUniqueOrThrow({ where: { id: b.projectId } })).status).toBe("draft");
  });

  it("are out of touch after 30 silent minutes", async () => {
    const { user } = await authedUser();
    const old = await mcpBuild(user.id, { lastReportAt: new Date(Date.now() - 31 * 60_000) });
    expect((await getBuildView(user.id, old.projectId))?.build).toMatchObject({ runnerLost: true, source: "mcp" });
    const fresh = await mcpBuild(user.id, { lastReportAt: new Date(Date.now() - 10 * 60_000) });
    expect((await getBuildView(user.id, fresh.projectId))?.build.runnerLost).toBe(false);
  });
});
