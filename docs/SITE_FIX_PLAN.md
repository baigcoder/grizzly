# Site fix plan (audit of 2026-12-22)

> This is the audit. The plan of work is now in `REDESIGN_PLAN.md`; its steps replace the phases below.

Audited: https://grizzly-new.vercel.app (production, commit `ea91b28`) against https://www.ciaoenergy.com.
Method: real Chrome with the GPU on, 1440x900 and 390x844. Screenshots are in `docs/audit-2026-12-22/`.
Test machine: laptop with Intel UHD graphics. Frame rates come from headless Chrome; confirm them in a normal window.

File and line references are to commit `ea91b28`, not to the older code in this folder (see phase 0).

## Measurements

| | Live site | Reference |
|---|---|---|
| Longest freeze while loading | **9.8-10.2 s** (two runs) | 1.7 s |
| Time blocked on shader compiles | 11.0 s, one shader 6.4-9.4 s | not measured |
| Frame rate, hero to flavor scroll | 26 fps | 39 fps |
| Slowest 5% of frames, same scroll | 74 ms | 45 ms |
| Frame rate, next chapter | 29 fps (one 436 ms hitch) | 40 fps |

## Findings

### Critical
1. **10 second freeze on load.** The stage background shader (`webgl/stage.ts`) compiles moon, mountains, stars and
   twilight code. The home, product and mix scenes set all of these to 0. The scene constructor also calls `animate(0)`
   straight after `compileAsync` (`sceneManager.ts`, about line 410), which makes the browser wait for the compile.
2. **White ball on the can lid**, on the hero, flavor, benefit, tagline and product screens. It is `updateRimGlints()`
   (`sceneManager.ts:1767`): a 2D glow sprite held in front of the rim, so it reads as fog, not as light on metal.
3. **The store takes orders it cannot send.** "Add to bag", "Available now" and "On sale now" lead to a checkout that
   sends nothing (it says so only after submit). The newsletter form does not store the address. Prices are labelled
   "placeholder price".
4. **The canonical domain does not exist.** Canonical and sitemap URLs use www.grizzlyenergy.pk, which has no DNS
   record, so search engines and shared links are pointed at a dead address.

### Hero
5. Two popups (limited edition card, storage notice) cover the lower third and squeeze the flavor slider.
6. The can sits right under the logo with no air. The reference leaves a clear gap and frames the can with a lit
   fixture above and a pedestal below; ours has neither, so the can floats without a stage.
7. The composition is flat: cans are nearly upright and in a line. The reference leans the centre can about 12 degrees
   and tumbles the side cans, with a clear low-left to high-right slope.
8. Can edges are jagged, with white speckles on the rims.

### Scroll and motion
9. The first scroll plays the "roar". The bear is cut up by a brightness threshold, so it shows as white shards behind
   the can and reads as a rendering error. It also shakes the camera during the most important transition.
10. The wheel paging matches the reference (1.5 s, ease-out). The poor feel comes from frame rate, not from the easing.
11. Weight physics exists (`canPhysics.ts`) but is capped at 4 degrees and applied only to the selected can, so it can
    hardly be seen. The ring looks frozen when it moves.

### Light
12. The lit benefit block is a hard-edged bright blue rectangle that looks like a screen. The reference is a soft, dim
    spotlight on a near-black can.
13. The flavor and tagline backgrounds are flat mid-blue. The reference falls off to near-black at the edges, which is
    what makes its can stand out.
14. On the product page the label is dull and low contrast, worse than the shop thumbnails of the same can.

### Page by page
| Page | Problem |
|---|---|
| Home, benefits (phone) | Copy and tag sit on top of the can's label and barcode |
| Home, FAQ (desktop) | The title fills the screen and no question is visible |
| Home, newsletter | The can fan covers the words "THE PACK" |
| Product (desktop) | White ball; dull can; storage notice touches the can; "placeholder price" beside the price |
| Product (phone) | Storage notice covers the pack sizes; the short description appears twice |
| Shop | The buy link looks like a code label, not a button; the right side of each card is empty; the stripe pattern is cut off mid-card |
| Mix | The tray starts below the fold; the preview cans look faded, as if disabled |
| Limited | The strongest page. "On sale now" is not true yet |
| About | "HB" stands in for a founder photo; the last two flavors are left alone on a second row |
| Halal and Zamzam | The seal was almost empty 3.5 s after load; the glowing horizon runs through the footer wordmark |
| Stores | A "find a store" page with no stores |
| Bag, checkout (empty) | The checkout button overlaps the cans; large empty area above the footer |
| Privacy | Clear and honest; card titles are cramped |
| 404 | Good |

### To confirm
15. WebGL context loss: with three browsers loading at once, one page lost its GPU context and then failed to create a
    new one. After a loss, the code only sets a flag; it never rebuilds textures or shows the fallback.

## Plan

### Phase 0: get on the right code
- This folder is at `01f9eae`; production is 11 commits ahead. Fast-forward `main` (no uncommitted changes), then branch.
- Done when: a local build shows the same hero as production.

### Phase 1: stop the bleeding
- Split the stage shader: a studio and flavor-field version for the scenes in use, with the night code removed.
- Wait for `compileAsync` before the first draw. Turn off shader error checks in production builds.
- Delete `updateRimGlints` and its sprites. Give the lid its highlight from the environment map.
- Remove the roar's bear plane and camera shake. Keep the sound.
- Move both popups off the hero: storage notice as one slim line, limited card only from the lineup onward.
- Done when: no freeze over 1 s on this laptop, no white ball on any page, nothing covers the hero.

### Phase 2: rebuild the hero
- Recompose: more air under the logo, centre can leaning, side cans tumbled on a clear slope.
- Add a stage that belongs to Grizzly (a lit ring above, a dark rock or ice plinth below), not a copy of Ciao's parts.
- Fix the jagged edges: find out why the 4-sample smoothing is not reaching the rims, then clamp rim highlights.
- Done when: side-by-side shots at 1440, 1920, 1024 and 390 px hold up against the reference.

### Phase 3: light and physics
- Benefit light: replace the rectangle with a soft-edged spotlight, near-black can around it.
- Backgrounds: darken the edges, keep colour only behind the can.
- Physics: let every can in the ring swing with its neighbour's delay, raise the cap to about 8 degrees on a flick, and
  let the featured can lag and settle after each chapter. Keep it off under reduced motion.
- Speed: find the per-frame cost first (floor reflections, 12-tap blur, 4x smoothing), then cut the largest.
- Done when: the hero to flavor scroll runs at 39 fps or better on this laptop, matching the reference.

### Phase 4: product page and shop
- Relight the product can so the label is at least as rich as its thumbnail.
- Product, phone: price, pack size and Add to bag visible without the notice over them; remove the repeated text.
- Shop: real buttons, larger cans, use the full card width.
- Mix: tray visible on first screen, full-strength cans.

### Phase 5: remaining pages
- Fix each row of the page table above, phone benefits first.
- Handle WebGL context loss: rebuild the scene, or show the static fallback.

### Phase 6: launch readiness (needs decisions from the owner)
- Ordering: connect a real order route, or change the buttons to "Coming soon".
- Newsletter: connect it, or hide it.
- Domain: register and connect grizzlyenergy.pk, or point canonical URLs at the working address.
- Confirm prices, caffeine, sugar, ingredients and the halal certifier. The label data still marks these as TODO.

### Checks after every phase
Lint, typecheck, unit tests, end-to-end tests, production build, then the same screenshots and timings as above.
