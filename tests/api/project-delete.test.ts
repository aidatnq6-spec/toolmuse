import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { DELETE } from "@/app/api/projects/[id]/route";
import { db } from "@/lib/db";
import { getObject, projectKey, putObject } from "@/lib/storage";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(() => stop());
beforeEach(resetDb);

const del = (cookie: string, id: string) => DELETE(new Request("http://localhost/x", { method: "DELETE", headers: { cookie } }), { params: Promise.resolve({ id }) });
const seed = async (userId: string) => {
  const p = await db.project.create({ data: { userId, title: "P", config: {}, scenes: { create: { index: 0, description: "d", camera: "c", action: "a", dialogue: "" } } } });
  const key = projectKey(userId, p.id, "scenes/0/a.png");
  await putObject(key, Buffer.from("x"), "image/png");
  return { p, key };
};

describe("DELETE /api/projects/[id]", () => {
  it("removes the project and its files, and nothing else", async () => {
    const { user, cookie } = await authedUser();
    const gone = await seed(user.id);
    const kept = await seed(user.id);
    await db.job.create({ data: { userId: user.id, projectId: gone.p.id, type: "script", status: "done" } });
    expect((await del(cookie, gone.p.id)).status).toBe(200);
    expect(await db.project.findMany({ select: { id: true } })).toEqual([{ id: kept.p.id }]);
    await expect(getObject(gone.key)).rejects.toThrow();
    expect((await getObject(kept.key)).toString()).toBe("x");
  });

  it("refuses another user's project and a logged-out request", async () => {
    const { user } = await authedUser();
    const { p, key } = await seed(user.id);
    const other = await authedUser("c@d.vn");
    expect((await del(other.cookie, p.id)).status).toBe(404);
    expect((await del("", p.id)).status).toBe(401);
    expect((await getObject(key)).toString()).toBe("x");
  });

  it("refuses while work is queued or running", async () => {
    const { user, cookie } = await authedUser();
    const { p } = await seed(user.id);
    for (const status of ["queued", "running"] as const) {
      await db.job.deleteMany();
      await db.job.create({ data: { userId: user.id, projectId: p.id, type: "render", status } });
      expect((await del(cookie, p.id)).status).toBe(409);
    }
    expect(await db.project.count()).toBe(1);
  });

  it("is not blocked by a queued contact-sheet job", async () => {
    const { user, cookie } = await authedUser();
    const { p } = await seed(user.id);
    await db.job.create({ data: { userId: user.id, projectId: p.id, type: "render_sheet", status: "queued" } });
    expect((await del(cookie, p.id)).status).toBe(200);
    expect(await db.project.count()).toBe(0);
  });

  it("refuses while a build is queued or running", async () => {
    const { user, cookie } = await authedUser();
    const { p } = await seed(user.id);
    const build = (status: "queued" | "running" | "done") =>
      db.build.create({ data: { userId: user.id, projectId: p.id, templateId: "concept-02-lam-phat-long", templateName: "Concept 02", input: {}, status } });
    for (const status of ["queued", "running"] as const) {
      await db.build.deleteMany();
      await build(status);
      expect((await del(cookie, p.id)).status).toBe(409);
    }
    expect(await db.project.count()).toBe(1);
    await db.build.deleteMany();
    await build("done");
    expect((await del(cookie, p.id)).status).toBe(200);
  });
});
