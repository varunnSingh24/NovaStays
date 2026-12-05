import type { GsapKit } from "./gsap";

type Gsap = GsapKit["gsap"];

/**
 * The small entrances every homepage chapter shares, so nothing simply appears:
 *   section label  the number lifts, its hairline draws, the name slides in
 *   [data-rise]    a title rises from behind its mask (wrap it in <Rise>)
 *   [data-fade]    a line of copy fades up; data-fade="0.1" delays it
 * Text fades with opacity, never visibility, so screen readers and the
 * keyboard reach it before it has played.
 * Call at the END of a chapter's motion setup (after any pins, so trigger
 * positions include the pin spacing). Each plays once. Static tier: never
 * called, so the server-rendered page is untouched.
 */
export function entrances(gsap: Gsap) {
  const once = (el: Element, start = "top 88%") => ({ trigger: el, start, once: true });

  gsap.utils.toArray<HTMLElement>("[data-sl]").forEach((el) => {
    const tl = gsap.timeline({ scrollTrigger: once(el, "top 90%") });
    const n = el.querySelector("[data-sl-n]");
    const rule = el.querySelector("[data-sl-rule]");
    const text = el.querySelector("[data-sl-t]");
    if (n) tl.from(n, { yPercent: 100, opacity: 0, duration: 0.9, ease: "expo.out" }, 0);
    if (rule) tl.from(rule, { scaleX: 0, transformOrigin: "0 50%", duration: 1.1, ease: "expo.inOut" }, 0.08);
    if (text) tl.from(text, { opacity: 0, x: -14, duration: 1, ease: "expo.out" }, 0.35);
  });

  gsap.utils.toArray<HTMLElement>("[data-rise]").forEach((el) =>
    gsap.from(el, { yPercent: 105, duration: 1.3, ease: "expo.out", scrollTrigger: once(el.parentElement ?? el, "top 86%") }),
  );

  gsap.utils.toArray<HTMLElement>("[data-fade]").forEach((el) =>
    gsap.from(el, { opacity: 0, y: 24, duration: 1.1, ease: "expo.out", delay: Number(el.dataset.fade) || 0, scrollTrigger: once(el) }),
  );
}
