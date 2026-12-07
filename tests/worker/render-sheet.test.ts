import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "@/worker/registry";
import { runJob } from "@/worker/runner";
import { db } from "@/lib/db";
import { getObject, headObject, projectKey, putObject } from "@/lib/storage";
import { runFfmpeg } from "@/lib/media/ffmpeg";
import { resetDb } from "../helpers/db";
import { startFakeS3 } from "../helpers/s3";
import { seedProject } from "../helpers/fixtures";

let stop: () => Promise<void>;
const dir = mkdtempSync(join(tmpdir(), "muse-rs-"));
let long: Buffer;
let short: Buffer;

beforeAll(async () => {
  stop = await startFakeS3();
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=540x960:rate=10:duration=5", "-pix_fmt", "yuv420p", join(dir, "long.mp4")]);
  await runFfmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=540x960:rate=10:duration=1", "-pix_fmt", "yuv420p", join(dir, "short.mp4")]);
  long = readFileSync(join(dir, "long.mp4"));
  short = readFileSync(join(dir, "short.mp4"));
}, 60_000);
afterAll(() => stop());
beforeEach(resetDb);

async function seed(video: Buffer) {
  const { user, project } = await seedProject();
  const render = await db.render.create({ data: { projectId: project.id, status: "done", settings: {} } });
  const outputKey = projectKey(user.id, project.id, `renders/${render.id}.mp4`);
  await putObject(outputKey, video, "video/mp4");
  await db.render.update({ where: { id: render.id }, data: { outputKey } });
  await db.project.update({ where: { id: project.id }, data: { status: "done" } });
  const job = await db.job.create({ data: { userId: user.id, projectId: project.id, renderId: render.id, type: "render_sheet" } });
  return { user, project, render, job };
}

describe("render_sheet job", () => {
  it("stores the sheet JPEG and its layout on the render (no Google key needed)", async () => {
    const { render, job, user, project } = await seed(long);
    expect(await runJob(job.id)).toBe("done");
    const r = await db.render.findUniqueOrThrow({ where: { id: render.id } });
    expect(r.sheetKey).toContain(`u/${user.id}/p/${project.id}/renders/${render.id}/sheet-`);
    expect(await headObject(r.sheetKey!)).not.toBeNull();
    const jpg = await getObject(r.sheetKey!);
    expect(jpg[0]).toBe(0xff);
    expect(jpg[1]).toBe(0xd8);
    const layout = r.sheetLayout as { cols: number; rows: number; times: number[] };
    expect(layout).toMatchObject({ cols: 5, rows: 4 });
    expect(layout.times).toHaveLength(20);
  }, 60_000);

  it("replaces an older sheet object", async () => {
    const { render, job, user, project } = await seed(long);
    const old = projectKey(user.id, project.id, `renders/${render.id}/sheet-old.jpg`);
    await putObject(old, Buffer.from("x"), "image/jpeg");
    await db.render.update({ where: { id: render.id }, data: { sheetKey: old } });
    expect(await runJob(job.id)).toBe("done");
    expect(await headObject(old)).toBeNull();
    expect((await db.render.findUniqueOrThrow({ where: { id: render.id } })).sheetKey).not.toBe(old);
  }, 60_000);

  it("ends quietly when the render was deleted before it ran", async () => {
    const { render, job, user } = await seed(long);
    await db.render.delete({ where: { id: render.id } });
    // The job row cascades away with the render; a message that arrives late is skipped.
    expect(await runJob(job.id)).toBe("skipped");
    expect(await db.job.count({ where: { userId: user.id } })).toBe(0);
  });

  it("ends without error when the render has no video any more", async () => {
    const { render, job } = await seed(long);
    await db.render.update({ where: { id: render.id }, data: { outputKey: null } });
    expect(await runJob(job.id)).toBe("done");
    expect((await db.render.findUniqueOrThrow({ where: { id: render.id } })).sheetKey).toBeNull();
  });

  it("a 1 second video fails the job only: render done, project unchanged, no sheet", async () => {
    const { render, job, project } = await seed(short);
    expect(await runJob(job.id)).toBe("failed");
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("failed");
    const r = await db.render.findUniqueOrThrow({ where: { id: render.id } });
    expect(r).toMatchObject({ status: "done", sheetKey: null, error: null });
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe("done");
    expect(await db.job.count({ where: { type: "render_sheet" } })).toBe(1); // no auto-retry
  }, 60_000);
});
