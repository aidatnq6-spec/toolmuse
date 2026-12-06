import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/jobs/queue", async (orig) => ({ ...(await orig<object>()), enqueue: vi.fn().mockRejectedValue(new Error("pg-boss down")) }));

import { db } from "@/lib/db";
import { saveUserKey } from "@/lib/apikey";
import { startPublishing } from "@/lib/publish/start";
import { resetDb } from "../helpers/db";

beforeEach(resetDb);

describe("startPublishing when the queue is down", () => {
  it("marks the posts failed so the user can retry, instead of leaving them stuck", async () => {
    const user = await db.user.create({ data: { email: "q@b.vn", passwordHash: "x" } });
    await saveUserKey(user.id, "upk_test_key_123", "uploadpost");
    await db.publishSettings.create({ data: { userId: user.id, profile: "me", platforms: ["tiktok", "youtube"] } });
    const project = await db.project.create({ data: { userId: user.id, title: "P", config: {} } });
    const render = await db.render.create({ data: { projectId: project.id, settings: {}, status: "done", outputKey: "k" } });
    expect(await startPublishing(render, user.id)).toBe(0);
    const posts = await db.post.findMany();
    expect(posts).toHaveLength(2);
    for (const p of posts) expect(p).toMatchObject({ status: "failed", error: "Chưa xếp được việc đăng, hãy bấm Thử lại" });
  });
});
