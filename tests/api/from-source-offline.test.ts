import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

vi.hoisted(() => {
  process.env.MEDIA_MODE = "offline";
});
import { POST } from "@/app/api/projects/from-idea/route";
import { db } from "@/lib/db";
import { stopQueue } from "@/lib/jobs/queue";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

beforeEach(resetDb);
afterAll(() => stopQueue());

describe("sample video in offline mode", () => {
  it("is refused up front instead of pretending to study it", async () => {
    const { cookie } = await authedUser();
    const body = JSON.stringify({ idea: "cà phê", referenceUrl: "https://youtu.be/dQw4w9WgXcQ" });
    const res = await POST(new Request("http://localhost/x", { method: "POST", headers: { cookie }, body }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("chế độ thử");
    expect(await db.project.count()).toBe(0);
  });
});
