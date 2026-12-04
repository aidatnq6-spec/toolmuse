import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";

// enqueue fails as if pg-boss were down; everything else is real.
vi.mock("@/lib/jobs/queue", async (orig) => ({
  ...(await orig<typeof import("@/lib/jobs/queue")>()),
  enqueue: vi.fn().mockRejectedValue(new Error("pg-boss down")),
}));

import { POST as fromIdea } from "@/app/api/projects/from-idea/route";
import { POST as script } from "@/app/api/projects/[id]/script/route";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { authedUser, ctx } from "../helpers/auth";
import { startFakeS3 } from "../helpers/s3";
import { seedProject } from "../helpers/fixtures";
import { SESSION_COOKIE, createSession } from "@/lib/auth/session";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());
beforeEach(resetDb);

const post = (cookie: string, body?: unknown) =>
  new Request("http://localhost/x", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("when the job cannot be queued", () => {
  it("from-idea leaves no project behind", async () => {
    const { user, cookie } = await authedUser();
    const { saveUserKey } = await import("@/lib/apikey");
    await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
    await fromIdea(post(cookie, { idea: "mèo" })).catch(() => {});
    expect(await db.project.count()).toBe(0);
  });

  it("the script route puts the project back to its earlier status", async () => {
    const { user, project } = await seedProject();
    const cookie = `${SESSION_COOKIE}=${await createSession(user.id)}`;
    await script(post(cookie), ctx({ id: project.id })).catch(() => {});
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe("draft");
  });
});
