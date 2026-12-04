import { describe, it, expect } from "vitest";
import { agentsForRoom } from "@/components/office/layout";
import { ROOM_IDS, type OfficeSnapshot, type WorkingJob } from "@/lib/admin/office";

const empty = (): OfficeSnapshot => ({
  generatedAt: "",
  draftCount: 0,
  attention: [],
  rooms: Object.fromEntries(ROOM_IDS.map((id) => [id, { projectCount: 0, errorCount: 0, queued: 0, working: [], projects: [] }])) as unknown as OfficeSnapshot["rooms"],
});
const job = (i: number, sceneIndex: number | null = i): WorkingJob => ({
  jobId: `j${i}`, userEmail: "thuy…@gmail.com", projectTitle: "Dê nỉ Tết", sceneIndex, startedAt: new Date().toISOString(),
});

describe("agentsForRoom", () => {
  it("leaves everyone idle on an empty system, with three video desks", () => {
    const snap = empty();
    for (const id of ROOM_IDS) expect(agentsForRoom(id, snap).every((a) => !a.working)).toBe(true);
    expect(agentsForRoom("video", snap)).toHaveLength(3);
    expect(agentsForRoom("script", snap)).toHaveLength(1);
  });

  it("says what an idle image or video agent is waiting for (work done by hand in Google Flow)", () => {
    const snap = empty();
    const p = { id: "p", title: "Mèo", userEmail: "a…@b.vn", mine: true, updatedAt: "", scenesDone: 2, scenesTotal: 4 };
    snap.rooms.video.projects = [{ ...p, stage: "video" }, { ...p, id: "q", stage: "video" }];
    snap.rooms.video.projectCount = 2;
    expect(agentsForRoom("video", snap)[0]).toEqual({ seat: 0, working: false, label: "Chờ clip 2/4 cảnh · Mèo (+1)" });
    expect(agentsForRoom("video", snap)[1].label).toBeNull();
    snap.rooms.image.projects = [{ ...p, stage: "image" }];
    snap.rooms.image.projectCount = 1;
    expect(agentsForRoom("image", snap)[0].label).toBe("Chờ ảnh 2/4 cảnh · Mèo");
    snap.rooms.video.working = [job(0)];
    expect(agentsForRoom("video", snap)[1].label).toBeNull();
  });

  it("puts the script writer to work with a label naming the job", () => {
    const snap = empty();
    snap.rooms.script.working = [job(0, null)];
    const [a] = agentsForRoom("script", snap);
    expect(a.working).toBe(true);
    expect(a.label).toBe("Dê nỉ Tết · thuy…@gmail.com");
  });

  it("labels scene jobs with the 1-based scene number", () => {
    const snap = empty();
    snap.rooms.image.working = [job(0, 2)];
    expect(agentsForRoom("image", snap)[0].label).toBe("Cảnh 3 · Dê nỉ Tết · thuy…@gmail.com");
  });

  it("fills the three video desks and shows the overflow on the third", () => {
    const snap = empty();
    snap.rooms.video.working = [0, 1, 2, 3, 4].map((i) => job(i));
    const agents = agentsForRoom("video", snap);
    expect(agents.every((a) => a.working)).toBe(true);
    expect(agents[2].label!.endsWith("(+2)")).toBe(true);
  });

  it("has the boss at the desk exactly when a video waits for the boss's review", () => {
    const snap = empty();
    expect(agentsForRoom("review", snap)[0].working).toBe(false);
    snap.rooms.review.projectCount = 2;
    expect(agentsForRoom("review", snap)[0]).toMatchObject({ working: true, label: "2 video chờ Anh" });
  });

  it("lets the boss play while sent-back videos wait on their makers", () => {
    const snap = empty();
    snap.rooms.review.changesCount = 3;
    expect(agentsForRoom("review", snap)[0].working).toBe(false);
  });

  it("has nobody in the finished-video store", () => {
    expect(agentsForRoom("done", empty())).toHaveLength(0);
  });
});
