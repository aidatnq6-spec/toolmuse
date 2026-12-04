"use client";
/** Office furniture built from primitives (Kenney's CC0 kit could not be downloaded automatically; see public/office/LICENSES.md). */
import type { ReactNode } from "react";

type P = { position?: [number, number, number]; rotation?: number; children?: ReactNode };

const Box = ({ size, at, color, emissive }: { size: [number, number, number]; at: [number, number, number]; color: string; emissive?: string }) => (
  <mesh position={at}>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} emissive={emissive ?? "#000"} emissiveIntensity={emissive ? 0.9 : 0} roughness={0.8} />
  </mesh>
);

const Group = ({ position = [0, 0, 0], rotation = 0, children }: P) => (
  <group position={position} rotation={[0, rotation, 0]}>
    {children}
  </group>
);

/** Desk with a monitor; the screen glows in the room colour while its agent works. */
export function Desk({ glow, color, ...p }: P & { glow: boolean; color: string }) {
  return (
    <Group {...p}>
      <Box size={[1.8, 0.08, 0.9]} at={[0, 0.75, 0]} color="#8d6e63" />
      {[-0.82, 0.82].map((x) => (
        <Box key={x} size={[0.08, 0.75, 0.8]} at={[x, 0.375, 0]} color="#5d4037" />
      ))}
      <Box size={[0.9, 0.55, 0.05]} at={[0, 1.12, -0.25]} color="#222" emissive={glow ? color : undefined} />
      <Box size={[0.08, 0.25, 0.08]} at={[0, 0.9, -0.25]} color="#333" />
      <Box size={[0.6, 0.03, 0.2]} at={[0, 0.8, 0.12]} color="#444" />
    </Group>
  );
}

export function Chair(p: P) {
  return (
    <Group {...p}>
      <Box size={[0.6, 0.08, 0.6]} at={[0, 0.48, 0]} color="#37474f" />
      <Box size={[0.6, 0.6, 0.08]} at={[0, 0.8, 0.28]} color="#37474f" />
      <Box size={[0.08, 0.44, 0.08]} at={[0, 0.22, 0]} color="#263238" />
    </Group>
  );
}

export function Plant(p: P) {
  return (
    <Group {...p}>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[0.22, 0.18, 0.5, 12]} />
        <meshStandardMaterial color="#a1887f" />
      </mesh>
      <mesh position={[0, 0.8, 0]}>
        <sphereGeometry args={[0.4, 12, 10]} />
        <meshStandardMaterial color="#43a047" roughness={1} />
      </mesh>
    </Group>
  );
}

export function Sofa({ color = "#ff8a65", ...p }: P & { color?: string }) {
  return (
    <Group {...p}>
      <Box size={[2, 0.4, 0.8]} at={[0, 0.3, 0]} color={color} />
      <Box size={[2, 0.6, 0.2]} at={[0, 0.7, 0.3]} color={color} />
      {[-0.95, 0.95].map((x) => (
        <Box key={x} size={[0.2, 0.55, 0.8]} at={[x, 0.45, 0]} color={color} />
      ))}
    </Group>
  );
}

/** Shelf; `items` small boxes stand for finished videos. */
export function Shelf({ items = 0, color = "#ffd54f", ...p }: P & { items?: number; color?: string }) {
  return (
    <Group {...p}>
      {[0.4, 1.1, 1.8].map((y) => (
        <Box key={y} size={[2.4, 0.06, 0.5]} at={[0, y, 0]} color="#6d4c41" />
      ))}
      {[-1.18, 1.18].map((x) => (
        <Box key={x} size={[0.06, 2.1, 0.5]} at={[x, 1.05, 0]} color="#5d4037" />
      ))}
      {Array.from({ length: Math.min(items, 18) }, (_, i) => (
        <Box key={i} size={[0.28, 0.4, 0.3]} at={[-1 + (i % 6) * 0.4, 0.63 + Math.floor(i / 6) * 0.7, 0]} color={color} />
      ))}
    </Group>
  );
}

export function Trophy(p: P) {
  return (
    <Group {...p}>
      <Box size={[0.5, 0.15, 0.5]} at={[0, 0.07, 0]} color="#5d4037" />
      <mesh position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.25, 0.08, 0.5, 16]} />
        <meshStandardMaterial color="#ffca28" metalness={0.8} roughness={0.25} />
      </mesh>
    </Group>
  );
}

/** Whiteboard / screen on a wall. */
export function Board({ color = "#eceff1", w = 2.4, h = 1.3, ...p }: P & { color?: string; w?: number; h?: number }) {
  return (
    <Group {...p}>
      <Box size={[w, h, 0.06]} at={[0, 1.5, 0]} color={color} />
    </Group>
  );
}

/** Camera on a tripod, for the video room. */
export function CameraRig(p: P) {
  return (
    <Group {...p}>
      {[0, 2.1, 4.2].map((a) => (
        <mesh key={a} position={[Math.sin(a) * 0.2, 0.6, Math.cos(a) * 0.2]} rotation={[Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3]}>
          <cylinderGeometry args={[0.03, 0.03, 1.25, 6]} />
          <meshStandardMaterial color="#333" />
        </mesh>
      ))}
      <Box size={[0.45, 0.3, 0.6]} at={[0, 1.35, 0]} color="#212121" />
    </Group>
  );
}
