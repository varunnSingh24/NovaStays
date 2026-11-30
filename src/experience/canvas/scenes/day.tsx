"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { COMMON, FULLSCREEN_VERT } from "../shaders/common";
import { useReadySignal, useTextures, useViewSize } from "../shared-canvas";

/** Grade per moment: temperature, tint, exposure, vignette. */
const GRADES: Record<string, [number, number, number, number]> = {
  DAWN: [-0.15, 0.1, 0.06, 0.18],
  NOON: [0, 0, 0.02, 0.12],
  GOLDEN: [0.28, -0.25, 0, 0.22],
  NIGHT: [-0.22, 0.05, -0.25, 0.38],
};

const FRAG = /* glsl */ `
  ${COMMON}
  uniform sampler2D uA;
  uniform sampler2D uB;
  uniform float uRatioA;
  uniform float uRatioB;
  uniform vec2 uFocalA;
  uniform vec2 uFocalB;
  uniform float uMix;        // 0 → A, 1 → B
  uniform vec4 uGrade;       // temperature, tint, exposure, vignette
  uniform vec2 uRes;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    float r = uRes.x / uRes.y;
    // The incoming photo settles from a slight zoom.
    vec2 zb = (vUv - 0.5) / (1.0 + 0.08 * (1.0 - uMix)) + 0.5;
    vec3 a = texture2D(uA, coverUv(vUv, r, uRatioA, uFocalA)).rgb;
    vec3 b = texture2D(uB, coverUv(zb, r, uRatioB, uFocalB)).rgb;
    // Noise dissolve instead of a flat fade: light seems to move across the room.
    float n = fbm(vUv * vec2(3.0 * r, 3.0) + uTime * 0.03);
    float m = smoothstep(n - 0.18, n + 0.18, uMix * 1.36 - 0.18);
    vec3 col = mix(a, b, m);
    col = grade(col, uGrade.x, uGrade.y, uGrade.z);
    col *= 1.0 - uGrade.w * smoothstep(0.35, 1.0, distance(vUv, vec2(0.5)) * 1.3);
    col = grain(col, gl_FragCoord.xy, uTime, 0.035);
    gl_FragColor = vec4(col, 1.0);
  }
`;

type Moment = { slot: string; url: string; ratio: number; focal: [number, number] };
type Props = { sceneId: string; moments: Moment[]; state: { current: { progress: number } } }; // progress: 0..n-1

/** 04 — A Day at Urban Nova: noise-dissolve cross-fades with a moving colour grade. */
export function DayScene({ sceneId, moments, state }: Props) {
  const size = useViewSize();
  const tex = useTextures(moments.map((m) => m.url));
  const mat = useRef<THREE.ShaderMaterial>(null);
  const smooth = useRef(0);
  useReadySignal(sceneId, Boolean(tex));

  const uniforms = useMemo(
    () => ({
      uA: { value: null as THREE.Texture | null },
      uB: { value: null as THREE.Texture | null },
      uRatioA: { value: 1.5 },
      uRatioB: { value: 1.5 },
      uFocalA: { value: new THREE.Vector2(0.5, 0.5) },
      uFocalB: { value: new THREE.Vector2(0.5, 0.5) },
      uMix: { value: 0 },
      uGrade: { value: new THREE.Vector4() },
      uRes: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
    }),
    [],
  );

  useFrame(({ clock }) => {
    const u = mat.current?.uniforms;
    if (!u || !tex) return;
    smooth.current += (state.current.progress - smooth.current) * 0.12;
    const p = Math.max(0, Math.min(moments.length - 1, smooth.current));
    const i = Math.min(moments.length - 2, Math.floor(p));
    const t = p - i;
    const A = moments[i];
    const B = moments[i + 1] ?? A;
    u.uA.value = tex[i];
    u.uB.value = tex[i + 1] ?? tex[i];
    u.uRatioA.value = A.ratio;
    u.uRatioB.value = B.ratio;
    u.uFocalA.value.set(...A.focal);
    u.uFocalB.value.set(...B.focal);
    u.uMix.value = t;
    const ga = GRADES[A.slot] ?? GRADES.NOON;
    const gb = GRADES[B.slot] ?? GRADES.NOON;
    u.uGrade.value.set(...(ga.map((v, k) => v + (gb[k] - v) * t) as [number, number, number, number]));
    u.uRes.value.set(size.width, size.height);
    u.uTime.value = clock.elapsedTime;
  });

  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial ref={mat} vertexShader={FULLSCREEN_VERT} fragmentShader={FRAG} uniforms={uniforms} depthTest={false} depthWrite={false} />
    </mesh>
  );
}
