/**
 * Device tiers (docs/MOTION_SPEC.md):
 *   full    desktop-class: pointer, ≥1024px, WebGL2 on a real GPU, ≥4 cores
 *   lite    phones, tablets, weak or software GPUs: GSAP + CSS, no heavy WebGL
 *   static  reduced motion or Save-Data: no scroll-jacking, opacity fades only
 *
 * The server always renders the static page; the tier only adds on top.
 * Pure given its inputs, so it's unit-tested.
 */
export type Tier = "full" | "lite" | "static";

export type TierSignals = {
  reducedMotion: boolean;
  saveData: boolean;
  finePointer: boolean;
  width: number;
  cores: number;
  memoryGb: number | null;
  webgl2: boolean;
  renderer: string | null;
};

const SOFTWARE = /swiftshader|llvmpipe|software|basic render|mesa offscreen/i;

export function decideTier(s: TierSignals): Tier {
  if (s.reducedMotion || s.saveData) return "static";
  const capableGpu = s.webgl2 && !(s.renderer && SOFTWARE.test(s.renderer));
  const capableCpu = s.cores >= 4 && (s.memoryGb == null || s.memoryGb >= 4);
  return s.finePointer && s.width >= 1024 && capableGpu && capableCpu ? "full" : "lite";
}

/** Read the signals from the browser. Only call on the client. */
export function readSignals(): TierSignals {
  const mq = (q: string) => window.matchMedia(q).matches;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  let webgl2 = false;
  let renderer: string | null = null;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (gl) {
      webgl2 = true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    webgl2 = false;
  }
  return {
    reducedMotion: mq("(prefers-reduced-motion: reduce)"),
    saveData: Boolean(nav.connection?.saveData),
    finePointer: mq("(pointer: fine)"),
    width: window.innerWidth,
    cores: nav.hardwareConcurrency ?? 4,
    memoryGb: nav.deviceMemory ?? null,
    webgl2,
    renderer,
  };
}

/** Tiers only ever step DOWN during a visit (frame budget missed), never up. */
export function downgrade(t: Tier): Tier {
  return t === "full" ? "lite" : "static";
}
