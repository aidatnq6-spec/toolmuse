import { describe, it, expect, beforeEach } from "vitest";
import { GET } from "@/app/api/admin/office/route";
import { db } from "@/lib/db";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";
import { resetDb } from "../helpers/db";

beforeEach(resetDb);

const get = async (email?: string) => {
  if (!email) return new Request("http://localhost/api/admin/office");
  const user = await db.user.create({ data: { email, passwordHash: "x" } });
  return new Request("http://localhost/api/admin/office", { headers: { cookie: `${SESSION_COOKIE}=${await createSession(user.id)}` } });
};

describe("GET /api/admin/office", () => {
  it("is 404 when logged out", async () => {
    expect((await GET(await get())).status).toBe(404);
  });

  it("is 404 for a logged-in non-admin", async () => {
    expect((await GET(await get("a@b.vn"))).status).toBe(404);
  });

  it("returns an all-zero snapshot to an admin on an empty system", async () => {
    const res = await GET(await get("boss@muse.vn"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.draftCount).toBe(0);
    for (const id of ["script", "image", "video", "render", "review", "done"]) {
      expect(body.rooms[id]).toMatchObject({ projectCount: 0, queued: 0, working: [], projects: [] });
    }
  });
});
