"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { doorRect } from "../../core/door";
import { COMMON, FULLSCREEN_VERT } from "../shaders/common";
import { useReadySignal, useTextures, useViewSize } from "../shared-canvas";

const FRAG = /* glsl */ `
  ${COMMON}
  uniform sampler2D uTex;
  uniform sampler2D uDepth;
  uniform float uHasDepth;
  uniform vec2 uRes;       // view size, px
  uniform float uImgRatio; // image w/h
  uniform vec2 uFocal;
  uniform float uProgress; // 0..1 through the pinned chapter
  uniform vec2 uPointer;   // -1..1, eased
  uniform vec4 uDoor;      // start inset x, top, radius (px), unused
  uniform float uTime;
  varying vec2 vUv;

  // Rounded top corners only (the doorway is flat-topped, softly radiused).
  float doorMask(vec2 px, float open) {
    float inX = uDoor.x * (1.0 - open);
    float top = uDoor.y * (1.0 - open);
    float r = uDoor.z * (1.0 - open);
    vec2 pTop = vec2(px.x, uRes.y - px.y); // y from the top
    float left = inX, right = uRes.x - inX;
    float inside = step(left, pTop.x) * step(pTop.x, right) * step(top, pTop.y);
    // corners
    vec2 cl = vec2(left + r, top + r), cr = vec2(right - r, top + r);
    if (pTop.y < top + r) {
      if (pTop.x < left + r) inside *= 1.0 - smoothstep(r - 1.0, r + 0.5, distance(pTop, cl));
      if (pTop.x > right - r) inside *= 1.0 - smoothstep(r - 1.0, r + 0.5, distance(pTop, cr));
    }
    return inside;
  }

  void main() {
    float open = clamp(uProgress / 0.62, 0.0, 1.0);
    float scale = 1.14 - 0.14 * uProgress;
    vec2 uv = (vUv - 0.5) / scale + 0.5;
    vec2 cuv = coverUv(uv, uRes.x / uRes.y, uImgRatio, uFocal);

    // Depth: a real depth map if supplied; otherwise near at the bottom, far at the window.
    float d = uHasDepth > 0.5 ? texture2D(uDepth, cuv).r : smoothstep(0.15, 1.0, 1.0 - vUv.y) * 0.75 + 0.25 * (1.0 - distance(vUv, vec2(0.62, 0.62)));
    vec2 parallax = (d - 0.5) * (vec2(uPointer.x, uPointer.y * 0.6) * 0.012 + vec2(0.0, uProgress * 0.045));
    vec3 col = texture2D(uTex, cuv + parallax).rgb;

    // A little breathing room in the shadows as you walk through, then grain.
    col *= 1.0 - 0.18 * smoothstep(0.55, 1.15, distance(vUv, vec2(0.5)));
    col = grain(col, gl_FragCoord.xy, uTime, 0.035);
    float a = doorMask(vUv * uRes, open);
    gl_FragColor = vec4(col * a, a);
  }
`;

type Props = {
  sceneId: string;
  url: string;
  depthUrl: string | null;
  ratio: number;
  focal: [number, number];
  state: { current: { progress: number } };
};

/**
 * 01 — The Arrival in WebGL: same photo, same doorway, plus depth parallax
 * driven by scroll and (gently) by the pointer.
 */
export function ArrivalScene({ sceneId, url, depthUrl, ratio, focal, state }: Props) {
  const size = useViewSize();
  const tex = useTextures([url, depthUrl]);
  const mat = useRef<THREE.ShaderMaterial>(null);
  const pointer = useRef(new THREE.Vector2());
  useReadySignal(sceneId, Boolean(tex?.[0]));

  const uniforms = useMemo(
    () => ({
      uTex: { value: null as THREE.Texture | null },
      uDepth: { value: null as THREE.Texture | null },
      uHasDepth: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uImgRatio: { value: ratio },
      uFocal: { value: new THREE.Vector2(focal[0], focal[1]) },
      uProgress: { value: 0 },
      uPointer: { value: new THREE.Vector2() },
      uDoor: { value: new THREE.Vector4() },
      uTime: { value: 0 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ratio, focal[0], focal[1]],
  );

  useFrame(({ pointer: p, clock }) => {
    const u = mat.current?.uniforms;
    if (!u || !tex?.[0]) return;
    u.uTex.value = tex[0];
    u.uDepth.value = tex[1] ?? tex[0];
    u.uHasDepth.value = tex[1] ? 1 : 0;
    u.uRes.value.set(size.width, size.height);
    const door = doorRect(size.width, size.height, parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
    u.uDoor.value.set(door.x, door.y, door.r, 0);
    u.uProgress.value += (state.current.progress - u.uProgress.value) * 0.2;
    pointer.current.lerp(p, 0.05);
    u.uPointer.value.copy(pointer.current);
    u.uTime.value = clock.elapsedTime;
  });

  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial ref={mat} vertexShader={FULLSCREEN_VERT} fragmentShader={FRAG} uniforms={uniforms} transparent depthTest={false} depthWrite={false} />
    </mesh>
  );
}
