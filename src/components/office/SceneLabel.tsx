"use client";
import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

type Props = {
  position: [number, number, number];
  zIndex: number;
  style?: CSSProperties;
  children: ReactNode;
};

const v = new THREE.Vector3();

/**
 * HTML pinned to a point in the 3D scene, centred on it.
 * Stands in for drei's <Html>, which unmounts its inner React root synchronously and so
 * makes React complain ("synchronously unmount a root while React was already rendering")
 * whenever the office page is left. Here the root is unmounted on the next tick instead.
 */
export function SceneLabel({ position, zIndex, style, children }: Props) {
  const group = useRef<THREE.Group>(null);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const el = useMemo(() => document.createElement("div"), []);
  const root = useRef<Root | null>(null);

  useLayoutEffect(() => {
    const target = gl.domElement.parentNode;
    if (!target) return;
    el.style.cssText = `position:absolute;top:0;left:0;z-index:${zIndex};`;
    target.appendChild(el);
    const r = (root.current = createRoot(el));
    return () => {
      root.current = null;
      el.remove();
      setTimeout(() => r.unmount());
    };
  }, [gl, el, zIndex]);

  useLayoutEffect(() => {
    root.current?.render(<div style={{ transform: "translate3d(-50%,-50%,0)", ...style }}>{children}</div>);
  });

  useFrame(() => {
    if (!group.current) return;
    group.current.getWorldPosition(v);
    const behind = v.project(camera).z > 1;
    const x = ((v.x + 1) / 2) * size.width;
    const y = ((1 - v.y) / 2) * size.height;
    el.style.display = behind ? "none" : "block";
    el.style.transform = `translate3d(${x}px,${y}px,0)`;
  });

  return <group ref={group} position={position} />;
}
