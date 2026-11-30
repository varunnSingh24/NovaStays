"use client";

import { PerspectiveCamera } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { COMMON } from "../shaders/common";
import { useReadySignal, useTextures, useViewSize } from "../shared-canvas";

const VERT = /* glsl */ `
  uniform float uBend;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.z -= sin(uv.x * 3.14159) * uBend; // a faint curve, as if printed on the ribbon
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FRAG = /* glsl */ `
  ${COMMON}
  uniform sampler2D uTex;
  uniform float uRatio;    // image w/h
  uniform vec2 uFocal;
  uniform float uFocus;    // 1 = in focus, 0 = far
  uniform float uHover;
  uniform vec2 uMouse;     // uv of the pointer on this plane
  uniform float uRipple;   // seconds since hover began
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    // Liquid ripple from the pointer, fading over ~1.2s.
    float d = distance(uv, uMouse);
    float wave = sin(d * 38.0 - uRipple * 9.0) * exp(-d * 6.0) * exp(-uRipple * 1.6) * uHover;
    uv += normalize(uv - uMouse + 1e-4) * wave * 0.012;
    vec2 cuv = coverUv(uv, 3.0 / 4.0, uRatio, uFocal);
    // Depth of field without a post pass: sample a smaller mip when out of focus.
    float blur = (1.0 - uFocus) * 4.0;
    vec3 col = texture2D(uTex, cuv, blur).rgb;
    float r = texture2D(uTex, cuv + vec2(wave * 0.004, 0.0), blur).r;
    col.r = mix(col.r, r, uHover);
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma), col, 0.55 + 0.45 * uFocus);   // desaturate away from focus
    col *= 0.5 + 0.5 * uFocus;                            // and dim
    col = grain(col, gl_FragCoord.xy, uTime, 0.03);
    gl_FragColor = vec4(col, 1.0);
  }
`;

type Unit = { id: string; url: string | null; ratio: number; focal: [number, number] };
type Props = {
  sceneId: string;
  units: Unit[];
  /** progress 0..1 from scroll; drag in "slots" from pointer drags; focus is written back for the DOM panel. */
  state: { current: { progress: number; drag: number; focus: number; hovering: number; focusRect?: { x0: number; y0: number; x1: number; y1: number } } };
  onOpen: (index: number) => void;
};

const STEP = 0.3; // radians between residences (arc ≈ plane width + a small gap)

export function RibbonScene({ sceneId, units, state: shared, onOpen }: Props) {
  const size = useViewSize();
  const textures = useTextures(units.map((u) => u.url));
  const group = useRef<THREE.Group>(null);
  const hoverStart = useRef<number[]>(units.map(() => -10));
  const rotation = useRef(0);
  useReadySignal(sceneId, Boolean(textures));

  const narrow = size.width / size.height < 1.2;
  const R = 6;
  // Sized to sit between the chapter title and the focus panel (DOM), not under them.
  const planeH = narrow ? 1.9 : 1.7;
  const lowered = narrow ? -0.1 : -0.15;
  const planeW = planeH * 0.75;

  const ids = units.map((u) => u.id).join();
  const uniforms = useMemo(
    () =>
      units.map((u) => ({
        uTex: { value: null as THREE.Texture | null },
        uRatio: { value: u.ratio },
        uFocal: { value: new THREE.Vector2(...u.focal) },
        uFocus: { value: 0 },
        uHover: { value: 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
        uRipple: { value: 10 },
        uTime: { value: 0 },
        uBend: { value: 0.12 },
      })),
    // Keyed on the residences, not the array's identity (a new array each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids],
  );

  const corner = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock, camera }, dt) => {
    if (!textures || !group.current) return;
    const state = shared.current;
    const last = units.length - 1;
    // Scroll sets the target slot; drags add on top. Eased, so drags carry inertia.
    // Turning the group by +i·STEP brings residence i to the front.
    const target = (state.progress * last + state.drag) * STEP;
    rotation.current += (target - rotation.current) * Math.min(1, dt * 5);
    group.current.rotation.y = rotation.current;
    const focusSlot = Math.max(0, Math.min(last, Math.round(rotation.current / STEP)));
    if (focusSlot !== state.focus) state.focus = focusSlot;

    group.current.children.forEach((child, i) => {
      // Write to the uniforms the material actually holds: three keeps the
      // object it compiled with, even if React hands it a new one later.
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      const u = mesh.material.uniforms as (typeof uniforms)[number];
      const offset = Math.abs(i * STEP - rotation.current) / STEP; // 0 = in front
      const f = Math.max(0, 1 - offset);
      u.uTex.value = textures[i];
      u.uFocus.value += (f - u.uFocus.value) * Math.min(1, dt * 6);
      u.uTime.value = clock.elapsedTime;
      u.uRipple.value = clock.elapsedTime - hoverStart.current[i];
      u.uHover.value += ((state.hovering === i ? 1 : 0) - u.uHover.value) * Math.min(1, dt * 6);
      // The focused plane lifts toward the viewer; the others fall back.
      const lift = 0.55 * u.uFocus.value;
      const a = i * STEP;
      mesh.position.set(Math.sin(a) * (R - lift), 0, -Math.cos(a) * (R - lift));
      mesh.scale.setScalar(1 + 0.06 * u.uFocus.value);
    });

    // Where the focused plane is on screen (View NDC, -1..1), so a click can
    // hand the photo to the DOM at exactly this rectangle (shared-element morph).
    const focused = group.current.children[focusSlot] as THREE.Mesh | undefined;
    if (focused) {
      focused.updateWorldMatrix(true, false);
      const box = focused.geometry.boundingBox ?? (focused.geometry.computeBoundingBox(), focused.geometry.boundingBox!);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) {
        corner.set(x, y, 0).applyMatrix4(focused.matrixWorld).project(camera);
        x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
      }
      state.focusRect = { x0, y0, x1, y1 };
    }
  });

  const live = (i: number) => (group.current?.children[i] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined)?.material.uniforms;
  const hover = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    if (e.uv) live(i)?.uMouse.value.copy(e.uv);
    shared.current.hovering = i;
  };

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 0.6]} fov={narrow ? 52 : 36} near={0.1} far={40} />
      <group ref={group} position={[0, lowered, 0]}>
        {units.map((u, i) => (
          <mesh
            key={u.id}
            rotation={[0, -i * STEP, 0]}
            onPointerMove={hover(i)}
            onPointerOver={(e) => {
              hover(i)(e);
              hoverStart.current[i] = live(i)?.uTime.value ?? 0; // the ripple starts now
              document.documentElement.dataset.ribbonHover = "1";
            }}
            onPointerOut={() => {
              if (shared.current.hovering === i) shared.current.hovering = -1;
              delete document.documentElement.dataset.ribbonHover;
            }}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(i);
            }}
          >
            <planeGeometry args={[planeW, planeH, 24, 1]} />
            <shaderMaterial vertexShader={VERT} fragmentShader={FRAG} uniforms={uniforms[i]} />
          </mesh>
        ))}
      </group>
    </>
  );
}
