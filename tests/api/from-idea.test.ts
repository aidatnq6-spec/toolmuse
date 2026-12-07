import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST } from "@/app/api/projects/from-idea/route";
import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { stopQueue } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(resetDb);

const req = (cookie: string, body: unknown) =>
  new Request("http://localhost/x", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });

describe("POST /api/projects/from-idea", () => {
  it("creates an idea project and starts the script", async () => {
    const { user, cookie } = await authedUser();
    await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
    const res = await POST(req(cookie, { idea: "cô gái dắt mèo đi dạo trên bãi biển", sceneCount: 3 }));
    expect(res.status).toBe(200);
    const { id } = await res.json();
    const project = await db.project.findUniqueOrThrow({ where: { id } });
    expect(project.title).toBe("cô gái dắt mèo đi dạo trên bãi biển");
    expect(project.status).toBe("scripting");
    expect(project.config).toMatchObject({ templateId: "y_tuong", sceneCount: 3, aspectRatio: "9:16", dialogue: false, productName: "" });
    expect(await db.job.count({ where: { projectId: id, type: "script", status: "queued" } })).toBe(1);
  });

  it("rejects an empty idea", async () => {
    const { user, cookie } = await authedUser();
    await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
    expect((await POST(req(cookie, { idea: "   " }))).status).toBe(400);
    expect(await db.project.count()).toBe(0);
  });

  it("creates nothing without a Google key", async () => {
    const { cookie } = await authedUser();
    const res = await POST(req(cookie, { idea: "mèo" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Bạn chưa nhập API key");
    expect(await db.project.count()).toBe(0);
  });

  describe("brand kit choice", () => {
    const kitData = (userId: string, name: string, isDefault = false) => ({
      userId,
      name,
      isDefault,
      primary: "#112233",
      accent: "#445566",
      text: "#ffffff",
      headingFont: "Be Vietnam Pro",
      bodyFont: "Be Vietnam Pro",
    });

    it("null means no kit even when a default exists", async () => {
      const { user, cookie } = await authedUser();
      await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
      await db.brandKit.create({ data: kitData(user.id, "Mặc định", true) });
      const res = await POST(req(cookie, { idea: "mèo", brandKitId: null }));
      expect(res.status).toBe(200);
      const project = await db.project.findUniqueOrThrow({ where: { id: (await res.json()).id } });
      expect(project.brandKitId).toBeNull();
    });

    it("absent uses the default kit", async () => {
      const { user, cookie } = await authedUser();
      await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
      const kit = await db.brandKit.create({ data: kitData(user.id, "Mặc định", true) });
      const res = await POST(req(cookie, { idea: "mèo" }));
      const project = await db.project.findUniqueOrThrow({ where: { id: (await res.json()).id } });
      expect(project.brandKitId).toBe(kit.id);
    });

    it("reads brandKitId from the JSON in a multipart form", async () => {
      const { user, cookie } = await authedUser();
      await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
      await db.brandKit.create({ data: kitData(user.id, "Mặc định", true) });
      const other = await db.brandKit.create({ data: kitData(user.id, "Khác") });
      const form = new FormData();
      form.set("data", JSON.stringify({ idea: "mèo", brandKitId: other.id }));
      const res = await POST(new Request("http://localhost/x", { method: "POST", headers: { cookie }, body: form }));
      expect(res.status).toBe(200);
      const project = await db.project.findUniqueOrThrow({ where: { id: (await res.json()).id } });
      expect(project.brandKitId).toBe(other.id);
    });

    it("another user's kit is 404 and creates nothing", async () => {
      const a = await authedUser("a@b.vn");
      const b = await authedUser("b@b.vn");
      await saveUserKey(a.user.id, "AIzaSyTESTKEY000000000000000000000000");
      const foreign = await db.brandKit.create({ data: kitData(b.user.id, "Của B") });
      const res = await POST(req(a.cookie, { idea: "mèo", brandKitId: foreign.id }));
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe("Không tìm thấy thương hiệu");
      expect(await db.project.count()).toBe(0);
    });
  });

  it("needs a session", async () => {
    expect((await POST(req("", { idea: "mèo" }))).status).toBe(401);
  });
});
