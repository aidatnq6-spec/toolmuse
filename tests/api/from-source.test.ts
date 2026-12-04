import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST } from "@/app/api/projects/from-idea/route";
import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { stopQueue } from "@/lib/jobs/queue";
import { getObject } from "@/lib/storage";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
let cookie: string;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(async () => {
  await stopQueue();
  await stop();
});
beforeEach(async () => {
  await resetDb();
  const a = await authedUser();
  cookie = a.cookie;
  await saveUserKey(a.user.id, "AIzaSyTESTKEY000000000000000000000000");
});

const json = (body: unknown) => POST(new Request("http://localhost/x", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) }));
const withVideo = (data: unknown, bytes: Buffer) => {
  const form = new FormData();
  form.set("data", JSON.stringify(data));
  form.set("video", new File([new Uint8Array(bytes)], "a.mp4", { type: "video/mp4" }));
  return POST(new Request("http://localhost/x", { method: "POST", headers: { cookie }, body: form }));
};
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(32)]);
const only = () => db.project.findFirstOrThrow({ include: { assets: true } });

describe("POST /api/projects/from-idea with a source", () => {
  it("starts from pasted text: titled after it, voice-over", async () => {
    expect((await json({ article: "Hội An đông khách\nNội dung bài", dialogue: true, sceneCount: 4 })).status).toBe(200);
    const p = await only();
    expect(p.title).toBe("Hội An đông khách");
    expect(p.config).toMatchObject({ article: "Hội An đông khách\nNội dung bài", speechMode: "long_tieng", templateId: "y_tuong" });
    expect((p.config as { idea: string }).idea).toBeTruthy();
  });

  it("starts from an article link, and refuses a link that is not one", async () => {
    expect((await json({ articleUrl: "https://vnexpress.net/bai-viet.html" })).status).toBe(200);
    expect((await only()).title).toBe("Bài viết từ vnexpress.net");
    expect((await json({ articleUrl: "javascript:alert(1)" })).status).toBe(400);
    expect(await db.project.count()).toBe(1);
  });

  it("starts from a YouTube link or an uploaded video, but always needs the user's own topic", async () => {
    expect((await json({ referenceUrl: "https://youtu.be/dQw4w9WgXcQ" })).status).toBe(400);
    expect((await json({ idea: "cà phê", referenceUrl: "https://www.tiktok.com/@a/video/1" })).status).toBe(400);
    expect((await withVideo({ idea: "cà phê" }, Buffer.from("not a video"))).status).toBe(400);
    expect(await db.project.count()).toBe(0);

    expect((await json({ idea: "cà phê", referenceUrl: "https://youtu.be/dQw4w9WgXcQ" })).status).toBe(200);
    expect((await only()).config).toMatchObject({ referenceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
    await db.project.deleteMany();

    expect((await withVideo({ idea: "cà phê" }, mp4)).status).toBe(200);
    const p = await only();
    expect(p.assets).toMatchObject([{ kind: "reference", mime: "video/mp4" }]);
    expect(await getObject(p.assets[0].storageKey)).toEqual(mp4);
    expect(await db.job.count({ where: { projectId: p.id, type: "script" } })).toBe(1);
  });
});
