"use client";
import { useEffect, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { OfficeSnapshot, RoomId } from "@/lib/admin/office";
import { Agent } from "@/components/office/Agent";
import { Board, CameraRig, Chair, Desk, Plant, Shelf, Sofa, Trophy } from "@/components/office/Furniture";
import { ROOMS, ROOM_SIZE, agentsForRoom, type RoomDef } from "@/components/office/layout";

export type OfficeSceneProps = {
  snapshot: OfficeSnapshot | null;
  selected: RoomId | null;
  onSelect: (room: RoomId) => void;
  paused: boolean;
  /** Bump to fly the camera back to the default view. */
  resetSignal: number;
};

const HOME_CAMERA = new THREE.Vector3(14, 14, 14);
const HOME_TARGET = new THREE.Vector3(0, 0, 0);
const WALL_H = 1.1;

/** The whole office: six rooms on a 3 × 2 grid, orbit/zoom/pan, click a room to focus it. */
export function OfficeScene(props: OfficeSceneProps) {
  const { snapshot, paused } = props;
  return (
    <div className="relative size-full">
      <Canvas dpr={[1, 1.5]} frameloop={paused ? "never" : "always"} shadows={false} camera={{ position: HOME_CAMERA.toArray(), fov: 40 }}>
        <color attach="background" args={["#11131a"]} />
        <ambientLight intensity={0.9} />
        <directionalLight position={[10, 18, 8]} intensity={1.4} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
          <planeGeometry args={[60, 40]} />
          <meshStandardMaterial color="#1b2a1f" />
        </mesh>
        {ROOMS.map((room) => (
          <Room key={room.id} room={room} {...props} />
        ))}
        <CameraRigControls {...props} />
      </Canvas>
      {snapshot && (
        <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-card/90 px-3 py-1 text-xs text-muted">
          Nháp: {snapshot.draftCount}
        </div>
      )}
    </div>
  );
}

/** OrbitControls plus a smooth fly-to when a room is selected or the view is reset. */
function CameraRigControls({ selected, resetSignal }: OfficeSceneProps) {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const [x, z] = ROOMS.find((r) => r.id === selected)!.center;
    const target = new THREE.Vector3(x, 0.5, z);
    goal.current = { target, pos: target.clone().add(new THREE.Vector3(6, 8, 7)) };
  }, [selected]);

  useEffect(() => {
    if (resetSignal) goal.current = { pos: HOME_CAMERA.clone(), target: HOME_TARGET.clone() };
  }, [resetSignal]);

  useFrame((_, dt) => {
    const g = goal.current;
    const c = controls.current;
    if (!g || !c) return;
    const k = Math.min(1, dt * 3);
    camera.position.lerp(g.pos, k);
    c.target.lerp(g.target, k);
    c.update();
    if (camera.position.distanceTo(g.pos) < 0.05) goal.current = null; // hand control back to the user
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan
      minDistance={6}
      maxDistance={40}
      maxPolarAngle={Math.PI / 2.2}
      onStart={() => (goal.current = null)}
    />
  );
}

function Room({ room, snapshot, selected, onSelect }: { room: RoomDef } & OfficeSceneProps) {
  const [cx, cz] = room.center;
  const data = snapshot?.rooms[room.id];
  const agents = snapshot ? agentsForRoom(room.id, snapshot) : room.seats.map((_, seat) => ({ seat, working: false, label: null }));
  const half = ROOM_SIZE / 2;
  const isSelected = selected === room.id;

  const sign =
    room.id === "review"
      ? `Chờ duyệt ${data?.projectCount ?? 0} · Cần sửa ${data?.changesCount ?? 0}`
      : room.id === "done"
        ? `Đã duyệt ${data?.projectCount ?? 0}`
        : `${data?.projectCount ?? 0} dự án${data?.queued ? ` · Chờ: ${data.queued}` : ""}`;

  return (
    <group position={[cx, 0, cz]}>
      {/* Floor: the click target for selecting the room. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(room.id);
        }}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <planeGeometry args={[ROOM_SIZE, ROOM_SIZE]} />
        <meshStandardMaterial color={isSelected ? "#3a3f52" : "#2a2e3b"} />
      </mesh>
      <Walls color={room.color} half={half} />

      <Html position={[0, WALL_H + 1.4, -half]} center distanceFactor={14} zIndexRange={[10, 0]}>
        <button
          type="button"
          onClick={() => onSelect(room.id)}
          className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-center shadow-lg ${
            isSelected ? "border-accent bg-accent text-accent-fg" : "border-border bg-card/95 text-foreground"
          }`}
        >
          <span className="block text-sm font-bold">{room.title}</span>
          <span className="block text-[11px] opacity-80">{sign}</span>
        </button>
      </Html>

      <RoomProps room={room} approved={room.id === "done" ? (data?.projectCount ?? 0) : 0} />

      {room.seats.map((seat, i) => {
        const a = agents[i];
        const [dx, dz] = seat.desk;
        return (
          <group key={i}>
            <Desk position={[dx, 0, dz]} glow={!!a?.working} color={room.color} />
            <Chair position={[dx, 0, dz + 0.75]} />
          </group>
        );
      })}
      {room.seats.map((seat, i) => {
        const a = agents[i];
        const [dx, dz] = seat.desk;
        return (
          <Agent
            key={i}
            working={!!a?.working}
            label={a?.label ?? null}
            seat={[dx, 0, dz + 0.75]}
            play={[seat.play[0], 0, seat.play[1]]}
            facing={Math.PI}
            color={room.id === "review" ? "#eceff1" : room.color}
            variant={i + room.id.length}
          />
        );
      })}
    </group>
  );
}

/** Low walls on three sides; the front stays open so the camera sees in. */
function Walls({ color, half }: { color: string; half: number }) {
  const wall = (pos: [number, number, number], size: [number, number, number]) => (
    <mesh position={pos}>
      <boxGeometry args={size} />
      <meshStandardMaterial color="#e8e4dc" />
    </mesh>
  );
  return (
    <group>
      {wall([0, WALL_H / 2, -half], [ROOM_SIZE, WALL_H, 0.15])}
      {wall([-half, WALL_H / 2, 0], [0.15, WALL_H, ROOM_SIZE])}
      {wall([half, WALL_H / 2, 0], [0.15, WALL_H, ROOM_SIZE])}
      {/* Accent strip on the back wall. */}
      <mesh position={[0, WALL_H + 0.03, -half]}>
        <boxGeometry args={[ROOM_SIZE, 0.06, 0.18]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
      </mesh>
    </group>
  );
}

/** Decor that tells the rooms apart. */
function RoomProps({ room, approved }: { room: RoomDef; approved: number }) {
  switch (room.id) {
    case "script":
      return (
        <>
          <Board position={[-2.2, 0, -3.85]} />
          <Plant position={[-3.2, 0, 3]} />
        </>
      );
    case "image":
      return (
        <>
          <Board position={[2.2, 0, -3.85]} color="#fff8e1" w={1.6} h={1.6} />
          <Plant position={[3.2, 0, 3]} />
        </>
      );
    case "video":
      return (
        <>
          <Board position={[0, 0, -3.85]} color="#2e7d32" w={6} h={1.8} />
          <CameraRig position={[-3, 0, 0.6]} rotation={2.4} />
        </>
      );
    case "render":
      return (
        <>
          <Board position={[2.3, 0, -3.85]} color="#263238" w={2.2} h={1.2} />
          <Sofa position={[1.8, 0, 2.6]} rotation={Math.PI} color="#7e57c2" />
        </>
      );
    case "review":
      return (
        <>
          <Sofa position={[-2, 0, 2.6]} rotation={Math.PI} />
          <Trophy position={[3, 0, -3.3]} />
          <Plant position={[3.2, 0, 3]} />
        </>
      );
    case "done":
      return (
        <>
          <Shelf position={[-1.5, 0, -3.5]} items={approved} />
          <Shelf position={[1.5, 0, -3.5]} items={Math.max(0, approved - 18)} />
          <Trophy position={[0, 0, 0]} />
        </>
      );
  }
}
