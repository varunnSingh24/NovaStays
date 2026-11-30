"use client";

import { PerformanceMonitor, View } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { useExperience } from "../core/experience";
import { sceneStore, type SceneEntry } from "./registry";
import { ArrivalScene } from "./scenes/arrival";
import { DayScene } from "./scenes/day";
import { FloorPlanScene } from "./scenes/floorplan";
import { RibbonScene } from "./scenes/ribbon";

const SCENES = { arrival: ArrivalScene, ribbon: RibbonScene, day: DayScene, floorplan: FloorPlanScene } as const;

/**
 * The one shared canvas: fixed over the page, transparent, pointer-events off
 * (R3F listens on <body> instead). Each registered scene draws only inside its
 * chapter's element (drei <View> scissoring). DPR clamped to [1, 1.75]. If the
 * frame budget is missed for a sustained period, the tier steps down to "lite"
 * and this whole canvas unmounts. The DOM versions underneath carry on.
 */
export default function SharedCanvas() {
  const entries = useSyncExternalStore(sceneStore.subscribe, sceneStore.entries, sceneStore.entries);
  const { downgrade } = useExperience();

  return (
    <Canvas
      flat
      linear
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", premultipliedAlpha: true }}
      eventSource={typeof document !== "undefined" ? document.body : undefined}
      eventPrefix="client"
      // Behind all content (the page colour is painted on <html>, below this).
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", pointerEvents: "none", zIndex: -1 }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          downgrade("WebGL context lost");
        });
      }}
    >
      <PerformanceMonitor ms={600} iterations={6} threshold={0.6} bounds={() => [45, 120]} flipflops={2} onFallback={() => downgrade("frame budget missed")} onDecline={({ fps }) => fps < 36 && downgrade(`frame rate ${Math.round(fps)}`)} />
      {entries.map((e) => (
        <SceneView key={e.id} entry={e} />
      ))}
    </Canvas>
  );
}

function SceneView({ entry }: { entry: SceneEntry }) {
  const Scene = SCENES[entry.name] as unknown as React.ComponentType<Record<string, unknown>>;
  return (
    <View track={entry.track as React.RefObject<HTMLElement>}>
      <Scene {...entry.props} sceneId={entry.id} />
    </View>
  );
}

// ── shared helpers for scenes ────────────────────────────────────────────────

const cache = new Map<string, Promise<THREE.Texture>>();
const loader = typeof window !== "undefined" ? new THREE.TextureLoader().setCrossOrigin("anonymous") : null;

/** Load (once per URL) a texture as raw sRGB with mipmaps (the ribbon's blur uses mip levels). */
export function loadTexture(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = loader!.loadAsync(url).then((t) => {
      t.colorSpace = THREE.NoColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    });
    cache.set(url, p);
  }
  return p;
}

export function useTextures(urls: (string | null | undefined)[]) {
  const [tex, setTex] = useState<(THREE.Texture | null)[] | null>(null);
  const key = urls.join("|");
  useEffect(() => {
    let alive = true;
    Promise.all(urls.map((u) => (u ? loadTexture(u).catch(() => null) : Promise.resolve(null)))).then((t) => alive && setTex(t));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return tex;
}

/** Tell the chapter its WebGL version is on screen, once a frame has actually rendered. */
export function useReadySignal(sceneId: string, loaded: boolean) {
  const frames = useRef(0);
  useFrame(() => {
    if (!loaded || frames.current > 2) return;
    if (++frames.current === 2) sceneStore.markReady(sceneId);
  });
  useEffect(() => () => sceneStore.markReady(sceneId, false), [sceneId]);
}

/** Size of the View this scene is drawn in (CSS px). */
export function useViewSize() {
  return useThree((s) => s.size);
}
