"use client";

import { ContactShadows, OrthographicCamera } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { sceneStore } from "../registry";
import { useViewSize } from "../shared-canvas";
import { theme } from "@/styles/theme.generated";

type Props = {
  sceneId: string;
  markup: string;
  /** The SVG viewBox [x, y, w, h]: the 2D drawing fills its box exactly, so the 3D top-down view frames the same rectangle. */
  viewBox: number[];
  wallHeight: number; // in SVG units
  rooms: { label: string; centroid: [number, number] }[];
  hotspots: { x: number; y: number }[];
  /** progress 0..1 through the pinned chapter (the 2D draw happens before 0.4). */
  state: { current: { progress: number } };
  labels: () => HTMLElement[];
  onHotspot: (index: number) => void;
};

/**
 * 06 — Floor plan to space. The plan's wall shapes are extruded into real walls
 * (generic: any SVG that follows the walls/rooms convention). The camera starts
 * straight down, exactly over the 2D drawing, so the handoff is seamless; then
 * walls rise, the view tilts to isometric and orbits a little. Room labels are
 * DOM elements, positioned each frame by projecting the room centres.
 */
export function FloorPlanScene({ sceneId, markup, viewBox, wallHeight, rooms, hotspots, state, labels, onHotspot }: Props) {
  const size = useViewSize();
  const root = useRef<THREE.Group>(null);
  const walls = useRef<THREE.Group>(null);
  const cam = useRef<THREE.OrthographicCamera>(null);
  const smooth = useRef(0);

  const { geometry } = useMemo(() => {
    const data = new SVGLoader().parse(markup);
    const shapes: THREE.Shape[] = [];
    for (const path of data.paths) {
      const node = path.userData?.node as Element | undefined;
      if (!node?.closest?.("#walls")) continue;
      shapes.push(...SVGLoader.createShapes(path));
    }
    const geo = new THREE.ExtrudeGeometry(shapes, { depth: wallHeight, bevelEnabled: false, curveSegments: 6 });
    return { geometry: geo };
  }, [markup, wallHeight]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  const [vx, vy, vw, vh] = viewBox;
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  const span = Math.max(vw, vh);
  // SVG y points down; the plan lies on XZ with walls rising along +Y.
  const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(x - cx, h, y - cy);

  useEffect(() => {
    // The scene is "ready" as soon as geometry exists (no textures).
    const id = requestAnimationFrame(() => sceneStore.markReady(sceneId));
    return () => {
      cancelAnimationFrame(id);
      sceneStore.markReady(sceneId, false);
    };
  }, [sceneId]);

  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    if (!walls.current || !cam.current || !root.current) return;
    smooth.current += (state.current.progress - smooth.current) * 0.15;
    const p = smooth.current;
    // Before the handoff the 2D drawing is on screen; draw nothing underneath it.
    root.current.visible = p > 0.4;
    const rise = THREE.MathUtils.smoothstep(p, 0.4, 0.72);
    const tilt = THREE.MathUtils.smoothstep(p, 0.5, 0.85);
    const orbit = THREE.MathUtils.smoothstep(p, 0.78, 1);
    walls.current.scale.y = Math.max(0.001, rise);

    // Top-down → isometric (35°) → +18° orbit.
    const elev = THREE.MathUtils.lerp(Math.PI / 2 - 0.001, 0.62, tilt);
    const az = THREE.MathUtils.lerp(0, -0.78, tilt) + 0.31 * orbit;
    const d = span * 2;
    cam.current.position.set(Math.cos(elev) * Math.sin(az) * d, Math.sin(elev) * d + wallHeight * 0.45 * tilt, Math.cos(elev) * Math.cos(az) * d);
    // World-up works at every angle: from almost straight above, the plan's top
    // (−Z, the SVG's top) is the screen's top, exactly like the 2D drawing.
    cam.current.up.set(0, 1, 0);
    cam.current.lookAt(0, wallHeight * 0.45 * tilt, 0); // centre the wall volume once tilted
    // Top-down, the frustum is exactly the viewBox (the 2D drawing's frame), so
    // the handoff doesn't jump; it widens as the view tilts so corners stay in.
    const aspect = size.width / size.height;
    const halfH = Math.max(vh / 2, vw / 2 / aspect) * (1 + 0.7 * tilt);
    cam.current.left = -halfH * aspect;
    cam.current.right = halfH * aspect;
    cam.current.top = halfH;
    cam.current.bottom = -halfH;
    cam.current.updateProjectionMatrix();

    // Room labels: project centres to the View and move the DOM labels there.
    const els = labels();
    rooms.forEach((r, i) => {
      const el = els[i];
      if (!el) return;
      v.copy(toWorld(r.centroid[0], r.centroid[1], wallHeight * 0.02)).project(cam.current!);
      el.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, -50%)`;
      el.style.opacity = String(THREE.MathUtils.smoothstep(p, 0.75, 0.9));
    });
  });

  return (
    <>
      <OrthographicCamera ref={cam} makeDefault manual near={-span * 10} far={span * 10} />
      <group ref={root} visible={false}>
      {/* Warm, soft light: the walls should read as bone, lit from the window side. */}
      <hemisphereLight args={[theme.colours.baseRaised, theme.colours.muted, 1.9]} />
      <directionalLight position={[span, span * 1.6, span * 0.6]} intensity={1.1} color={theme.colours.baseRaised} />
      <group ref={walls}>
        {/* Shape space is the SVG (x right, y down), extruded along +Z. Flip Z, then
            rotate +90° about X: (x, y, h) → (x, h, y). Walls rise from the floor. */}
        <mesh geometry={geometry} rotation={[Math.PI / 2, 0, 0]} position={[-cx, 0, -cy]} scale={[1, 1, -1]}>
          <meshStandardMaterial color={theme.colours.base} roughness={0.85} metalness={0} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <ContactShadows position={[0, 0.01, 0]} scale={span * 1.3} far={wallHeight * 1.2} blur={2.4} opacity={0.55} resolution={512} color={theme.colours.text} />
      {hotspots.map((h, i) => (
        <mesh key={i} position={toWorld(h.x, h.y, wallHeight * 1.25)} onClick={(e) => (e.stopPropagation(), onHotspot(i))}
          onPointerOver={() => (document.documentElement.dataset.ribbonHover = "1")} onPointerOut={() => delete document.documentElement.dataset.ribbonHover}>
          <sphereGeometry args={[span * 0.014, 24, 16]} />
          <meshStandardMaterial color={theme.colours.accent} emissive={theme.colours.accent} emissiveIntensity={0.6} />
        </mesh>
      ))}
      </group>
    </>
  );
}
