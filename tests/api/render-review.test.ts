import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { PUT } from "@/app/api/renders/[renderId]/review/route";
import { GET } from "@/app/api/projects/[id]/route";
import { db } from "@/lib/db";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { resetDb } from "../helpers/db";
import { ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { seedProject } from "../helpers/fixtures";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(resetDb);

const put = async (userId: string, body: unknown) =>
  new Request("http://localhost/x", {
    method: "PUT",
    headers: { cookie: `${SESSION_COOKIE}=${await createSession(userId)}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function seedRender(status: "done" | "running" = "done") {
  const { user, project } = await seedProject();
  const render = await db.render.create({ data: { projectId: project.id, settings: {}, status, outputKey: status === "done" ? "u/x/out.mp4" : null } });
  return { user, project, render };
}

describe("PUT /api/renders/[renderId]/review", () => {
  it("starts pending and can be approved", async () => {
    const { user, render } = await seedRender();
    expect(render.reviewStatus).toBe("pending");
    const res = await PUT(await put(user.id, { status: "approved" }), ctx({ renderId: render.id }));
    expect(res.status).toBe(200);
    const row = await db.render.findUniqueOrThrow({ where: { id: render.id } });
    expect(row.reviewStatus).toBe("approved");
    expect(row.reviewedAt).toBeInstanceOf(Date);
  });

  it("needs a note to request changes", async () => {
    const { user, render } = await seedRender();
    const res = await PUT(await put(user.id, { status: "changes_requested", note: "   " }), ctx({ renderId: render.id }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Hãy ghi rõ cần sửa gì");

    const ok = await PUT(await put(user.id, { status: "changes_requested", note: "Cảnh 3 bị nuốt chữ" }), ctx({ renderId: render.id }));
    expect(ok.status).toBe(200);
    expect(await db.render.findUniqueOrThrow({ where: { id: render.id } })).toMatchObject({ reviewStatus: "changes_requested", reviewNote: "Cảnh 3 bị nuốt chữ" });
  });

  it("back to pending clears the review time", async () => {
    const { user, render } = await seedRender();
    await PUT(await put(user.id, { status: "approved" }), ctx({ renderId: render.id }));
    await PUT(await put(user.id, { status: "pending" }), ctx({ renderId: render.id }));
    expect(await db.render.findUniqueOrThrow({ where: { id: render.id } })).toMatchObject({ reviewStatus: "pending", reviewedAt: null });
  });

  it("refuses a render that is not finished", async () => {
    const { user, render } = await seedRender("running");
    expect((await PUT(await put(user.id, { status: "approved" }), ctx({ renderId: render.id }))).status).toBe(409);
  });

  it("returns 404 for another user's render", async () => {
    const { render } = await seedRender();
    const other = await seedProject();
    expect((await PUT(await put(other.user.id, { status: "approved" }), ctx({ renderId: render.id }))).status).toBe(404);
  });

  it("rejects an unknown status", async () => {
    const { user, render } = await seedRender();
    expect((await PUT(await put(user.id, { status: "ok" }), ctx({ renderId: render.id }))).status).toBe(400);
  });

  it("shows the review and the speech budget in the project status", async () => {
    const { user, project, render } = await seedRender();
    await PUT(await put(user.id, { status: "changes_requested", note: "Đổi nhạc" }), ctx({ renderId: render.id }));
    const req = new Request("http://localhost/x", { headers: { cookie: `${SESSION_COOKIE}=${await createSession(user.id)}` } });
    const body = await (await GET(req, ctx({ id: project.id }))).json();
    expect(body.renders[0].review).toMatchObject({ status: "changes_requested", note: "Đổi nhạc" });
    expect(body.speechBudget).toBeGreaterThan(0);
  });
});
