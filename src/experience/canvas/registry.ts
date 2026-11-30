"use client";

import { useEffect, useId, useSyncExternalStore, type RefObject } from "react";
import { useExperience } from "../core/experience";

/**
 * Scene registry: chapters ask for a WebGL scene by NAME and give it the DOM
 * element to draw over. This file imports nothing from three.js, so chapters
 * stay light; the canvas chunk (loaded later, full tier only) maps names to
 * scenes. If the canvas never loads, nothing registers as ready and the DOM
 * version simply stays visible.
 */
export type SceneName = "arrival" | "ribbon" | "day" | "floorplan";

export type SceneEntry = {
  id: string;
  name: SceneName;
  track: RefObject<HTMLElement | null>;
  /** Plain data plus a mutable `state` object chapters write to from GSAP (no re-renders). */
  props: Record<string, unknown>;
};

let entries: SceneEntry[] = [];
const ready = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export const sceneStore = {
  subscribe,
  entries: () => entries,
  /** The canvas calls this once a scene's textures are uploaded and it has drawn a frame. */
  markReady(id: string, on = true) {
    if (on === ready.has(id)) return;
    if (on) ready.add(id);
    else ready.delete(id);
    emit();
  },
  isReady: (id: string) => ready.has(id),
};

/** Is any scene registered? (The host only loads the canvas when there's work for it.) */
export function useSceneCount() {
  return useSyncExternalStore(subscribe, () => entries.length, () => 0);
}

/**
 * Register a scene for the full tier. Returns true once the WebGL version is
 * drawing, so the chapter can fade its DOM stand-in.
 */
export function useWebGLScene(name: SceneName, track: RefObject<HTMLElement | null>, props: Record<string, unknown>, enabled = true) {
  const { tier } = useExperience();
  const id = useId();
  const on = enabled && tier === "full";

  useEffect(() => {
    if (!on) return;
    entries = [...entries, { id, name, track, props }];
    emit();
    return () => {
      entries = entries.filter((e) => e.id !== id);
      ready.delete(id);
      emit();
    };
    // props identity is owned by the caller (memoised); re-register only if it changes
  }, [on, id, name, track, props]);

  return useSyncExternalStore(subscribe, () => on && ready.has(id), () => false);
}
