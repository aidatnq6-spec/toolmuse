import type { OfficeSnapshot, RoomId } from "@/lib/admin/office";

/** Floor-plan units (1 ≈ 1 m). Rooms sit on a 3 × 2 grid around the origin. */
export const ROOM_SIZE = 8;
const STEP = ROOM_SIZE + 1;

export type Vec2 = [x: number, z: number];
export type Seat = { desk: Vec2; facing: number; play: Vec2 };
export type RoomDef = { id: RoomId; title: string; role: string; color: string; center: Vec2; seats: Seat[] };

/** One desk at the back wall facing the room, with a play spot near the front. */
const single = (play: Vec2 = [1.6, 1.8]): Seat[] => [{ desk: [0, -1.8], facing: 0, play }];

export const ROOMS: RoomDef[] = [
  { id: "script", title: "Biên kịch", role: "A.I viết kịch bản", color: "#f5b942", center: [-STEP, -STEP / 2], seats: single() },
  { id: "image", title: "Hoạ sĩ", role: "A.I tạo ảnh cảnh", color: "#4fc3f7", center: [0, -STEP / 2], seats: single() },
  {
    id: "video",
    title: "Quay phim",
    role: "A.I tạo video cảnh",
    color: "#ef5350",
    center: [STEP, -STEP / 2],
    seats: [
      { desk: [-2.4, -1.8], facing: 0, play: [-2, 2] },
      { desk: [0, -1.8], facing: 0, play: [0, 2.4] },
      { desk: [2.4, -1.8], facing: 0, play: [2, 2] },
    ],
  },
  { id: "render", title: "Dựng phim", role: "A.I ghép phim", color: "#ab47bc", center: [-STEP, STEP / 2], seats: single() },
  { id: "review", title: "Sếp duyệt", role: "Anh duyệt video", color: "#66bb6a", center: [0, STEP / 2], seats: single([1.8, 1.4]) },
  { id: "done", title: "Kho thành phẩm", role: "Video đã duyệt", color: "#ffd54f", center: [STEP, STEP / 2], seats: [] },
];

export const roomById = (id: RoomId) => ROOMS.find((r) => r.id === id)!;

export type AgentState = { seat: number; working: boolean; label: string | null };

/** Who sits where right now. Pure, so the mapping from jobs to characters is unit-tested. */
export function agentsForRoom(id: RoomId, snap: OfficeSnapshot): AgentState[] {
  const room = snap.rooms[id];
  if (id === "review") {
    // Only videos waiting for the boss; sent-back ones wait on their makers.
    const waiting = room.projectCount;
    return [{ seat: 0, working: waiting > 0, label: waiting > 0 ? `${waiting} video chờ Anh` : null }];
  }
  const seats = roomById(id).seats.length;
  // Nothing running, yet a project sits here: someone is making its images or clips by hand, e.g. in Google Flow.
  const next = room.working.length || room.queued ? undefined : room.projects[0];
  if (next && (id === "image" || id === "video")) {
    const more = room.projectCount > 1 ? ` (+${room.projectCount - 1})` : "";
    const label = `Chờ ${id === "image" ? "ảnh" : "clip"} ${next.scenesDone}/${next.scenesTotal} cảnh · ${next.title}${more}`;
    return Array.from({ length: seats }, (_, seat) => ({ seat, working: false, label: seat === 0 ? label : null }));
  }
  const overflow = Math.max(0, room.working.length - seats);
  return Array.from({ length: seats }, (_, seat) => {
    const job = room.working[seat];
    if (!job) return { seat, working: false, label: null };
    const scene = job.sceneIndex === null ? "" : `Cảnh ${job.sceneIndex + 1} · `;
    const more = seat === seats - 1 && overflow ? ` (+${overflow})` : "";
    return { seat, working: true, label: `${scene}${job.projectTitle} · ${job.userEmail}${more}` };
  });
}
