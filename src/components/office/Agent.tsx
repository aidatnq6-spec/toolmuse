"use client";
import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { SceneLabel } from "@/components/office/SceneLabel";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CHARACTER_URL, CLIPS } from "@/components/office/assets";

export type AgentProps = {
  working: boolean;
  label: string | null;
  /** Unresolved failures to flag above this agent's head. */
  errors: number;
  /** Room-local position of the chair (where it sits to work) and of its play spot. */
  seat: THREE.Vector3Tuple;
  play: THREE.Vector3Tuple;
  /** Y rotation while seated (facing the desk). */
  facing: number;
  color: string;
  /** Picks which play clip this agent prefers, so a room doesn't dance in sync. */
  variant: number;
};

const HEIGHT = 1.7;
const WALK_SPEED = 1.6;
const FADE = 0.4;

/** One AI staff member: sits and types while its role has a running job, otherwise goes and plays. */
export function Agent(props: AgentProps) {
  if (!CHARACTER_URL) return <FallbackAgent {...props} />;
  return (
    <ModelBoundary fallback={<FallbackAgent {...props} />}>
      {/* No fallback while loading: swapping out its <Html> mid-render upsets React. The robot is ~0.5 MB. */}
      <Suspense fallback={null}>
        <RobotAgent {...props} url={CHARACTER_URL} />
      </Suspense>
    </ModelBoundary>
  );
}

class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Moves `group` toward the seat or play spot; returns true once there. Shared by both renderings. */
function useWalk(group: React.RefObject<THREE.Group | null>, { working, seat, play, facing }: AgentProps) {
  const target = useMemo(() => new THREE.Vector3(...(working ? seat : play)), [working, seat, play]);
  const arrived = useRef(true);
  const first = useRef(true);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (first.current) {
      g.position.copy(target);
      first.current = false;
    }
    const step = target.clone().sub(g.position);
    step.y = 0;
    const dist = step.length();
    if (dist > 0.05) {
      arrived.current = false;
      g.position.addScaledVector(step.normalize(), Math.min(dist, WALK_SPEED * dt));
      g.rotation.y = Math.atan2(step.x, step.z);
    } else {
      arrived.current = true;
      // Seated: face the desk. Playing: face the room's front (towards the default camera).
      const want = working ? facing : 0;
      g.rotation.y += (want - g.rotation.y) * Math.min(1, dt * 6);
    }
  });
  return arrived;
}

function RobotAgent(props: AgentProps & { url: string }) {
  const { working, label, errors, color, variant } = props;
  const { scene, animations } = useGLTF(props.url);
  const group = useRef<THREE.Group>(null);
  const arrived = useWalk(group, props);

  // Each agent needs its own skeleton and its own tinted material.
  const { model, scale, arms } = useMemo(() => {
    const model = cloneSkinned(scene) as THREE.Group;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      if (mat.name === "Main") mat.color.set(color);
      mesh.material = mat;
    });
    // Children's world matrices must be current, or the box is measured in the armature's raw units.
    model.updateMatrixWorld(true);
    const height = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y || 1;
    const arms = ["LowerArmL", "LowerArmR"].map((n) => model.getObjectByName(n)).filter(Boolean) as THREE.Object3D[];
    return { model, scale: HEIGHT / height, arms };
  }, [scene, color]);

  const { actions } = useAnimations(animations, group);
  const current = useRef<string | null>(null);
  const play = CLIPS.play[variant % CLIPS.play.length];

  useFrame(({ clock }) => {
    const want = !arrived.current ? "Walking" : working ? CLIPS.work : play;
    if (want !== current.current) {
      const next = actions[want];
      if (next) {
        next.reset().fadeIn(FADE).play();
        if (current.current) actions[current.current]?.fadeOut(FADE);
        current.current = want;
      }
    }
    // "Sitting" is a still pose: tap the forearms so a working agent visibly types.
    if (working && arrived.current) {
      const t = clock.elapsedTime * 14 + variant;
      arms.forEach((a, i) => (a.rotation.x += Math.sin(t + i * Math.PI) * 0.18));
    }
  });

  useEffect(() => () => Object.values(actions).forEach((a) => a?.stop()), [actions]);

  return (
    <group ref={group}>
      <primitive object={model} scale={scale} />
      <Bubble working={working} label={label} errors={errors} />
    </group>
  );
}

/** Code-built stand-in (capsule body, sphere head) used when the robot model is missing or fails to load. */
function FallbackAgent(props: AgentProps) {
  const { working, label, errors, color, variant } = props;
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const arms = useRef<THREE.Mesh[]>([]);
  const arrived = useWalk(group, props);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + variant;
    if (!body.current) return;
    if (!arrived.current) {
      body.current.position.y = Math.abs(Math.sin(t * 10)) * 0.08;
    } else if (working) {
      body.current.position.y = -0.35;
      arms.current.forEach((a, i) => (a.rotation.x = -1.2 + Math.sin(t * 14 + i * Math.PI) * 0.25));
    } else {
      body.current.position.y = Math.abs(Math.sin(t * 3)) * 0.35;
      body.current.rotation.y = Math.sin(t * 1.5) * 0.6;
      arms.current.forEach((a, i) => (a.rotation.z = (i ? -1 : 1) * (0.4 + Math.abs(Math.sin(t * 3)) * 1.2)));
    }
  });

  return (
    <group ref={group}>
      <group ref={body}>
        <mesh position={[0, 0.75, 0]}>
          <capsuleGeometry args={[0.25, 0.6, 6, 12]} />
          <meshStandardMaterial color={color} />
        </mesh>
        <mesh position={[0, 1.3, 0]}>
          <sphereGeometry args={[0.22, 16, 12]} />
          <meshStandardMaterial color="#cfd8dc" />
        </mesh>
        {[-0.33, 0.33].map((x, i) => (
          <mesh key={x} position={[x, 0.95, 0]} ref={(m) => void (m && (arms.current[i] = m))}>
            <capsuleGeometry args={[0.07, 0.4, 4, 8]} />
            <meshStandardMaterial color={color} />
          </mesh>
        ))}
      </group>
      <Bubble working={working} label={label} errors={errors} />
    </group>
  );
}

function Bubble({ working, label, errors }: { working: boolean; label: string | null; errors: number }) {
  return (
    <SceneLabel position={[0, HEIGHT + 0.35, 0]} zIndex={20} style={{ pointerEvents: "none" }}>
      {errors > 0 && (
        <div className="mx-auto mb-1 w-fit whitespace-nowrap rounded-full bg-danger px-2 py-0.5 text-[11px] font-bold text-white shadow">! {errors} lỗi</div>
      )}
      <div
        className={`max-w-56 truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold shadow ${
          working ? "bg-accent text-accent-fg" : "bg-card/90 text-muted"
        }`}
      >
        {label ?? (working ? "Đang làm" : "Đang chơi")}
      </div>
    </SceneLabel>
  );
}

if (CHARACTER_URL) useGLTF.preload(CHARACTER_URL);
