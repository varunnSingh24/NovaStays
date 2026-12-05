# Motion spec: homepage and site-wide systems

Every moment is specified in three tiers. The server always renders the `static` tier, and the other two layer on top after hydration.

| Tier | Who gets it | What it means |
|---|---|---|
| **full** | Desktop or laptop, WebGL2, GPU tier ≥ 2 | GSAP timelines scrubbed to Lenis scroll, plus the shared WebGL canvas |
| **lite** | Phones, tablets, weak GPUs | GSAP + CSS. WebGL only for the hero shader on capable phones. Shorter pins. |
| **static** | `prefers-reduced-motion`, Save-Data, no WebGL | No scroll-jacking, no pins. Opacity fades of ≤ 200 ms only. Every photo and every line of copy is still there. |

The tier can step **down** at runtime if frame time misses budget (P90 > 22 ms over 2 s). It never steps up mid-session.

---

## Site-wide systems

### Scroll engine
- Lenis has `autoRaf: false` and is driven from `gsap.ticker`. `lenis.on('scroll', ScrollTrigger.update)`. `gsap.ticker.lagSmoothing(0)`.
- One `ScrollTrigger.refresh()` after fonts and hero image decode, and on resize (debounced).
- Lenis is **off** on `/checkout`, `/confirmed`, `/account` and `/admin`, in the static tier, and on touch devices (it only smooths wheel scrolling, so phones never download it). Scrollable overlays (calendar, gallery, sheets) carry `data-lenis-prevent`.
- Scrub smoothing: `scrub: 0.6` for imagery, `scrub: true` (exact) for anything that reads as a progress indicator, such as the clock or counters.

### Shared canvas
- One `<Canvas>`, fixed full-viewport at `z-index: 0` behind the DOM, mounted in the `(site)` layout. It's created only after the hero is interactive and the browser is idle (`requestIdleCallback`, 1.5 s timeout).
- Each chapter places a drei `<View track={domRef}>` in its own layout. The canvas renders only the views whose tracked element is on screen (scissored), so each chapter has its own scene and camera with **one** GL context.
- Global uniforms live in one store: `uScroll`, `uTime`, `uGrade` (temperature, tint, exposure), `uGrain`, `uPointer`. Every material reads them, so the colour grade in chapter 04 and the grain stay coherent without a postprocessing pass. That keeps it cheap.
- Textures load through a shared cache keyed by `photoId@width`, with KTX2 left out deliberately because our AVIF/WebP is already small. The 960 px variant is used by default and 1600 px only for the focused plane.
- Landing directly on a property page never loads three.js. The canvas stays mounted across a route change **only** while the Collection → property hand-off is running, then frees its scene and stops its frame loop.

### Cursor (pointer: fine only)
- A dot (6 px, bone) + ring (36 px, 1 px stone hairline), moved with `gsap.quickTo`. The dot follows with a 0.08 s lag and the ring with 0.35 s.
- Elements declare `data-cursor="view|drag|book"` plus an optional label. The ring morphs to 88 px with the label in 11 px uppercase grotesk (letter-spacing 0.12em), on a brass hairline for `book`.
- The native cursor is hidden only where the custom one is active, never over form inputs. There's no custom cursor on touch devices.

### Film grain
- CSS layer on all pages: a 128 px noise tile, `steps(6)` jitter animation, `opacity: 0.045`, `mix-blend-mode: overlay`, `pointer-events: none`. It's static in the static tier.
- On the homepage (full tier) the same grain is folded into the WebGL materials (`uGrain`), and the CSS layer is dimmed to avoid doubling it.

### Section tint
- Each chapter's background eases toward its lead photo's `dominantColor`, mixed 8–12% into ink. ScrollTrigger `onEnter` and `onEnterBack` tween the CSS variable `--section-tint` over 1.2 s.

### Image entrances (rotated so no two neighbours repeat)
1. Mask reveal: `clip-path: inset(100% 0 0 0)` → `inset(0)`, 1.4 s, `expo.out`
2. Scale settle: image scale 1.15 → 1 inside a fixed frame, 1.6 s
3. Directional wipe: `inset` from left, right or top, 1.1 s, `power3.inOut`
4. Curtain split: two halves sliding apart, used sparingly

The static tier uses opacity 0 → 1 over 200 ms.

### Chapter entrances (added December 2026)
Shared by every homepage chapter (`src/experience/core/entrances.ts`), so nothing between the big set pieces simply appears. Each plays once, as it reaches about 88% of the viewport:
- **Section label:** the number lifts (0.9 s), its hairline draws left to right (1.1 s, `expo.inOut`), then the name slides in from the left (1 s).
- **Titles** (`<Rise>`): rise from behind a mask, 1.3 s, `expo.out`.
- **Intro lines** (`data-fade`): fade up 24 px, 1.1 s, a beat after the title.
- **Collection on phones:** each photo opens upward in turn (clip-path, stagger 0.12 s) while it settles from 1.18× zoom; names and prices follow.
- **Footer:** the hairline draws, then the three columns fade up one after another. Text links underline from the left on hover or keyboard focus.

Text and links are faded with `opacity`, never `visibility`: screen readers and the keyboard reach them before the entrance has played.

### Reading progress and scroll cue
- A 2 px accent hairline across the top of the homepage fills as you scroll. It's the browser's own scroll timeline (`animation-timeline: scroll()`), so no script; where unsupported, and in the static tier, it isn't shown.
- Under the Arrival's "Scroll" label, a drop of light runs down a short line every 2.6 s (CSS, motion tiers only).

### Booking dock
- Appears once the hero has scrolled out (`ScrollTrigger` on 01 end). A pill labelled `Check availability` sits bottom-centre, 1 px brass hairline on ink at 80% with a backdrop blur of 0. (No glass: the brief rules it out.)
- On tap, Motion `layoutId` morphs the pill into a panel with a range calendar + guest stepper + `See residences`. The search goes to `/stay?from&to&guests`.
- Mobile: it morphs into a bottom sheet with drag-to-dismiss. It's hidden on property pages, where the booking card takes its place, and on checkout and admin.

### Route transitions
- **Curtain:** an ink panel rises (0.55 s, `expo.inOut`) with the destination name in display serif at 9vw. The route changes while the screen is covered, and once the new page's first image has decoded, the curtain lifts (0.6 s). A `TransitionLink` component starts it, and browser back and forward use the same curtain.
- **Shared element:** Collection plane → property hero (chapter 03), and "Other residences" card → hero through the View Transitions API where supported, falling back to the curtain.
- Static tier: a plain 150 ms cross-fade.

---

## 00 — Preloader (first visit per session only)

| | |
|---|---|
| **Full** | 1. The wordmark SVG strokes draw on (`stroke-dashoffset`, 1.2 s). 2. In parallel, 8 fragments of real unit photos (480 px variants) fly in from scattered positions and rotations and snap into a 4×2 tiling of the hero's crop. 3. A counter runs 000 → 100 in tabular-figure grotesk, bottom-left. 4. At 100 the tiles fuse (the gaps close) and the overlay fades. |
| **Progress source** | A real `Promise` set: fonts, the hero 1600 px decode, the 8 fragments. The counter is lerped so it never jumps backwards. Floor 1.0 s, ceiling 2.5 s (0.6 s and 1.2 s on phones), both counted from the start of the page load, not from when GSAP arrives: whatever hasn't loaded by then is skipped. GSAP starts downloading as soon as the homepage's code runs on a first visit, and if the ceiling has already passed when it arrives, the overlay leaves at double speed. |
| **LCP** | The hero `<img fetchpriority="high">` is already painted *under* the overlay, so the preloader doesn't change LCP. |
| **Lite** | Wordmark draw + counter only, ceiling 1.2 s. |
| **Static / repeat visit** | Skipped (`sessionStorage['uns:preloaded']`). |

## 01 — The Arrival (pinned, ~200 vh)

| | |
|---|---|
| **Layout** | Full-bleed hero photo seen through a tall, flat-topped doorway mask, centred-left on the 12-column grid. Headline lines sit at 14vw, left-aligned, overlapping the doorway edge. |
| **Full** | The DOM `<img>` renders first. When the canvas is ready, a WebGL plane with the *same* image, crop and transform takes over invisibly. Shader: `uv += (depth − 0.5) × uParallax × (uScroll + pointer × 0.15)`. Depth comes from the depth map, or a synthetic depth if none (see fallback). The timeline: the doorway mask scales from 1 → about 9× (past the viewport edges, so the camera "walks through"), and the photo scales 1.08 → 1.0 with depth parallax increasing to 0.035. At about 60% of the pin, the door frame's hairline edges pass the viewport and the photo is full-bleed. |
| **Headline** | "Not a rental." / "A residence.": each line rises from `yPercent: 110` behind an overflow mask, staggered 0.12 s, on load (not scrubbed). On scroll they drift up at 0.6× speed and fade at the end of the pin. |
| **Depth fallback** | With no depth map, the synthetic depth is a vertical gradient (bottom near, top far) times a soft radial falloff. It's convincing on interiors. If an admin uploaded a foreground cutout, we get 2-layer DOM parallax instead. |
| **Lite** | No WebGL on low-end phones. CSS `clip-path` doorway scales with scroll (1 → 5×), the photo scales, and the pin is shortened to 120 vh. Capable phones get the shader at DPR 1. |
| **Static** | Doorway mask fixed, photo full, headline visible. No pin. |

## 02 — Manifesto

| | |
|---|---|
| **Full** | Three lines in display serif at about 7vw, max 14 words a line. Words are split into spans on the server, so nothing shifts on hydration. Each word's opacity scrubs 0.15 → 1 as the section passes from 80% to 30% of the viewport. Behind it, the *next* chapter's lead photo, blurred (the 480 px variant with a 40 px CSS blur, scale 1.2), drifts on a slow `uTime`-driven Lissajous path at 30% opacity. |
| **Lite** | Same word scrub (cheap), with the background blur pre-baked into a still. |
| **Static** | All words at full opacity, still background. |

## 02½ — At a glance (added December 2026)

| | |
|---|---|
| **Layout** | A band between hairlines: section label in the left three columns, up to five figures across the other nine (two a row on phones, an odd last one takes the full row). Each figure has a small label line above (empty if unused) so they share a baseline. Below, the residence names in display serif, drifting right to left. |
| **Full / Lite** | As the figures reach 82% of the viewport: hairlines draw left to right, figures rise 32 px and fade in (stagger 0.09 s), and the numbers count up from 0 (1.4 s; rupee amounts 1.8 s, ticking in round hundreds, landing on the exact figure). The names drift one copy's width every 60 s (CSS, two copies, no seam), pausing on hover. |
| **Static** | Final numbers, one copy of the names, no movement. Screen readers always get the final figures; the counting digits and the drifting names are hidden from them. |

Numbered 03 when the manifesto is shown, so the chapters below move up one.

## 03 — The Collection (pinned, signature, ~400 vh)

| | |
|---|---|
| **Full** | 11 photo planes (3:4, cover photo, 960 px textures) placed on the inside of a cylinder, radius ≈ 6 world units, 32.7° apart (11 planes). The camera sits inside, slightly off-axis. Scroll maps to rotation, so one residence comes into focus per ≈ 36 vh. Drag (`data-cursor="drag"`) adds momentum with friction 0.92, and scrolling snaps to the nearest plane on idle. |
| **Focus** | The plane nearest the front lerps to `z + 0.6`, scale 1.06 and the sharp texture (the 1600 px variant swaps in). The others get depth-of-field faked per plane in the fragment shader: `textureLod`-style sampling of the 480 px variant mixed by distance from focus, plus a slight desaturation and 0.55 brightness. No postprocessing pass. |
| **Hover ripple** | The hovered plane gets a liquid ripple: ring displacement from `uMouseUV`, `uRippleTime` decaying over 1.2 s, chromatic offset of 0.002. |
| **Card info (DOM, accessible)** | A fixed panel, bottom-left, shows the focused unit: `04` / name / `2BHK · 4 guests` / `from ₹18,500 / night`. Every residence is also a real `<a>` in an off-canvas list, so keyboard and screen-reader users get a normal list. Arrow keys rotate the ribbon. |
| **Click → property** | 1. The other planes fall away (z −2, opacity 0, 0.5 s). 2. The clicked plane animates to the exact screen rect, aspect and focal-point crop of the property page's hero (known from the layout and the photo's focal point). 3. `router.push` at 70% of the animation. 4. The property page renders its hero `<img>` beneath. Once it has decoded, the plane fades and the canvas releases the scene. |
| **Lite** | No WebGL. A horizontal scroll-snap "coverflow": CSS 3D `rotateY` and scale driven by each card's offset from centre (ScrollTrigger on the horizontal scroller, or CSS `scroll-timeline` where supported). Tap → curtain transition. |
| **Static** | A vertical editorial list: alternating offset pairs, numbered, no pin. |

## 04 — A Day at Urban Nova (pinned, ~400 vh)

| | |
|---|---|
| **Stages** | Dawn (06:10) → Noon (12:40) → Golden Hour (17:50) → Night (22:30). Each stage has one photo (a chapter slot, or a `timeOfDay` photo from any unit), one line ("Coffee on the balcony before the city wakes."), and the unit name as a caption. |
| **Full** | A WebGL cross-fade between consecutive photos with a noise-dissolve mask (not a linear fade). `uGrade` tweens per stage: dawn is cool and lifted (temp −0.15, exposure +0.05), noon neutral, golden warm (+0.25, a slight magenta tint), night cool with crushed shadows and a vignette of 0.35. The grade also tints the DOM via `--section-tint`. |
| **Clock** | A minimal analog clock in the corner (SVG, 1 px hands, no numerals, just 4 hairline ticks). Hands are scrubbed exactly to the stage times, and the hour hand moves continuously. |
| **Lines** | Each line rises from a mask at the start of its stage and leaves upwards. One line on screen at a time. |
| **Lite** | DOM stack, CSS opacity cross-fades. The grade is a CSS overlay colour layer in `mix-blend-mode: soft-light`. Pin shortened to 240 vh. |
| **Static** | Four stacked editorial frames with their lines. A still clock face shows each time. |

## 05 — The Details

| | |
|---|---|
| **Full / lite** | A 5/7 split. On the left, sticky text: section number, title, and one short paragraph that swaps per image. On the right, detail photos (linen, marble, fittings, kitchen, bath) in a deliberately irregular column, alternating widths of 7 and 5 columns with overlaps. Each one enters with a clip-path wipe in a different direction (left, top, right, bottom, curtain). While in view, each runs a slow Ken Burns (scale 1.0 → 1.08 plus a 2% drift toward the focal point, over the length of its visibility). Captions count up when they appear: `Thread count 400`, `Ceiling 11 ft`, `Marble — Statuario`. Values come from `Unit.specs` and the chapter content. Count-ups use tabular figures, so widths don't jitter. |
| **Mobile** | The sticky text becomes a sticky header strip. Images go single column, still with varied wipes. |
| **Static** | Images visible, numbers at their final values. |

No WebGL in this chapter. It gives the GPU a rest between 04 and 06.

## 06 — Floor plan to space (pinned, ~300 vh)

| | |
|---|---|
| **Data** | `FloorPlan` of the featured unit (picked in the homepage editor). `svgMarkup`, scale, wall height, rooms, hotspots. |
| **Full** | 1. The SVG plan draws on (walls by `stroke-dashoffset`, then room labels fade in). 2. Cross-fade to the R3F scene: `SVGLoader` → `ShapeGeometry` → `ExtrudeGeometry` (depth = wall height), merged into one mesh. Isometric camera (orthographic, 35.26° / 45°) aligned so the extruded walls start *exactly* over the 2D drawing. 3. Walls scale up 0 → 1 in Y with scroll. Warm key light (2700 K), contact shadows, and a bone-coloured floor plane with subtle AO. 4. The camera orbits +18° and tilts a little. Room labels (projected DOM, so they stay accessible) fade in. 5. Hotspot dots (brass) pulse, and clicking one opens that room's photos in the gallery lightbox. |
| **Generic** | Driven entirely by data. Adding a plan to another unit in the admin makes it selectable here and on that unit's page (as a static plan). |
| **Lite** | No 3D. The 2D plan draws on, then a CSS 3D tilt (`rotateX(55deg) rotateZ(-45deg)`) gives an isometric read, with hotspots and labels intact. |
| **Static** | A flat plan with labelled rooms and tappable hotspots. |

## 07 — The Neighbourhood (pinned, ~250 vh)

> **Status after Phase 3:** every tier currently gets the 2D version: an SVG map with distance rings and pins (distances square-root scaled), drawn from the `Place` rows. The 3D OpenStreetMap scene below is not built yet: it needs the property's real address to bake the footprints, which is still "Needs info". It slots into the shared canvas like the other scenes once the address is in.

| | |
|---|---|
| **Data** | `scripts/bake-neighbourhood.ts` pulls building footprints within about 2 km of the property from OpenStreetMap (Overpass) once, simplifies them (Douglas–Peucker), projects them to local metres and stores the GeoJSON in Storage. Points come from `Place` rows (unitId = null) with travel times. |
| **Full** | A dark scene: buildings as one merged extruded mesh in warm ink, hairline edges (`EdgesGeometry`, stone at 25%), our building in brass with a soft emissive. The camera starts high over the property and dollies toward the horizon as you scroll. Pins pop in as the camera reaches each one (scale 0 → 1, `back.out`), with labels like `Airport — 42 min`, `Hospital — 6 min`, ordered by travel time so the nearest appear first. A thin route line draws from the property to each pin as it appears. |
| **Lite / mobile** | A pre-rendered still of the same scene (generated in the admin with a "Render map poster" button that runs the full scene in your browser and uploads a 1600 px image). DOM pins animate in over it. |
| **Static** | The still image plus a typographic list of places and times. |
| **Attribution** | "© OpenStreetMap contributors" in 10 px stone, bottom-right (required by the ODbL licence). |

## 08 — Guest Words (hidden when there are no published reviews)

| | |
|---|---|
| **Full / lite** | A horizontal marquee of quotes in display italic at about 4vw, separated by a brass hairline and the guest's name and city in small caps. Base speed 40 px/s, steered by scroll velocity (direction follows scroll and speed is boosted briefly). Hover eases it to 20% speed over 0.6 s. Seamless loop by duplicating the track. |
| **Static** | A stacked list of quotes with no motion. In every tier the marquee pauses on keyboard focus and is announced as a list (`role="list"`). |
| **Rule** | The section renders only if `Review.published = true` rows exist. We never generate filler. |

## 09 — Reserve

| | |
|---|---|
| **Composition** | Full screen. One large serif sentence acts as the form: "Stay with us from **[12 December]** to **[15 December]**, for **[two]**." Each bracketed word is a button, underlined with a brass hairline, that opens the range calendar or guest stepper inline (a popover anchored to the word, not a modal). A single CTA, `See what's free →`, goes to `/stay`. |
| **Motion** | The sentence assembles word by word on enter (y 40 → 0, stagger 0.04). The background holds a slow 0.5% breathing scale on a night-time photo. |
| **Accessibility** | It's a real `<form>`. Every inline control has a full label ("Check-in date, 12 December 2026"), and the calendar is a labelled grid with arrow-key navigation and disabled dates announced. |

## Footer

| | |
|---|---|
| **Motion** | The giant wordmark (`URBAN NOVA`, about 18vw) reveals letter by letter, each rising from a mask with a 0.05 s stagger, triggered when the footer is 85% in view (a trigger, not a scrub, so it finishes cleanly at the very bottom). Above it, hairline columns hold contact, WhatsApp, policies and social links. |
| **Static** | The wordmark is visible from the start. |

---

## Property page (`/residences/[slug]`): motion without WebGL

- The hero arrives from the Collection hand-off, or rises with the curtain. The name is set at 12vw, with a hairline facts row below (`4 guests · 2 beds · 2 baths · 1,180 sq ft · City view`).
- Room chapters alternate full-bleed, offset pairs and tall/wide contrasts, with image entrances rotated (see site-wide).
- The booking card is sticky on desktop and a bottom sheet on mobile. Motion here is limited to Motion micro-interactions, because this page is the fast lane.
- **Hero, arriving** (`residence/hero-motion.tsx`, added December 2026): after a 0.35 s beat (so a photo morphing in from the Collection lands first), the number and type slide in and their hairline draws, the name rises from behind its mask (1.4 s), the facts rule draws, then the facts and "All photos" fade up in turn.
- **Hero, leaving** (scrubbed): the photo drifts down 14% (8% on lite) and zooms to 1.08×; the words lift 30% and fade out by the time the hero is 70% gone.
- **Sections** (`residence/reveal.tsx`): the homepage's shared label entrance on every section; the story fades up; check-in and check-out, house rules, the cancellation ladder and each amenity group's names step in row by row (`data-reveal="rows"`, 0.07 s apart). A photo's hover zoom is switched off while its entrance zoom plays, so the two never fight.
- **Around the residence**: the map draws itself as it scrolls in. Distance rings expand, a line runs out to each place, the dots pop in and the names appear; a soft ring breathes out from the residence every 3 s (CSS). The list beside it steps in row by row.
- **Other residences**: the title rises, the photos open upward one after another (0.12 s apart).
- **Reading progress**: the same top hairline as the homepage.
- The booking card itself doesn't animate in: prices never move once shown.
- Static tier and reduced motion: none of the above. Text only ever fades with opacity, so it is in the accessibility tree before it plays.
- **Gallery** (fullscreen): drag or swipe with inertia, pinch-zoom (up to 3×, with pan bounds), arrow keys, Esc, a thumbnail strip, room labels, and a `07 / 24` counter. Focus is trapped and restored on close.

## Checkout and account (`/checkout/[code]`, `/account/*`): CSS only (added December 2026)

These pages are the quickest part of the site, so their motion adds no JavaScript. It's a small set of CSS classes in `globals.css` (`m-*`), written as "from" keyframes and gated on `:root:is([data-tier="full"],[data-tier="lite"])`. In the static tier and with reduced motion they don't run, so everything sits in its final place.

- `m-rise`: a page title rises from behind its mask (the same move as the homepage titles).
- `m-enter` with `stagger(i)`: a block fades up 14px, 60 ms after the one before it. Used on the booking summary, each price line, the checkout steps, the account lists (capped at seven steps, so a long list never waits) and the booking details.
- `m-photo`: the residence photo opens upward and settles from 1.12×.
- `m-flip`: the total and the Pay amount flip in again when the price changes (a coupon, say). They're keyed by the amount, so they only move when it changes.
- `m-pop`: a short confirmation ("Saved", "· Done", the cancel alert) appears without shifting anything around it.
- `m-open`: the code step of sign-in and the cancel confirmation open downward.
- `m-tick`: the colon in the hold countdown dims once a second.
- `m-check`: on "You're booked", a circle and tick draw themselves.
- `m-working`: while a payment is confirming, a hairline with a light sliding along it.
- Nothing that holds a price or a button moves once it's shown, apart from `m-flip` when the amount itself changes. Text only fades with opacity, so it is in the accessibility tree from the start.
