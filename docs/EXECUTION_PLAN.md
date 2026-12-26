# Execution plan (December 26, 2026)

`REDESIGN_PLAN.md` holds the design direction ("Cold Metal"). This file is how it gets built: what is changing in the
code, in what order, and how each step is checked. Work happens on the local branch `claude/redesign-2026-12`.

## Baseline (live code `ea91b28`, 1440x900 at 1x, NVIDIA Quadro T1000)

| | Measured | Target |
|---|---|---|
| Page ready | 11.3 s | under 3 s |
| Longest freeze while loading | 8.2 s | under 0.5 s |
| Scroll into the flavor section | 25 fps | 45 fps or more |
| Longest hitch while scrolling | 766 ms | under 100 ms |

## What was wrong, and the change that fixes it

1. **The 8 s freeze.** The background shader still compiled a whole night landscape (moon, aurora, clouds, three
   mountain layers, water) that every scene had switched off, and the first frame was drawn before the shaders were
   ready, so the page waited. → A small studio shader; nothing is drawn until every shader is compiled.
2. **Hitches while scrolling.** Effects compiled the first time they appeared, and the reflection map was rebuilt on
   each flavor change. → Everything is built and compiled behind the loader; the reflection map is built once.
3. **Blur.** A lens blur ran over the labels and 1x screens were drawn at 1x. → The blur is gone; capable desktop GPUs
   draw at 1.5x and step down only if they cannot hold the frame rate.
4. **Jagged white rims.** Edges were smoothed before highlights were compressed. → Tone mapping now happens in each
   material, so the canvas smooths finished colours.
5. **Fake-looking can.** No neck, "CD" rings on the base, hard rectangular reflections, a fog sprite on the lid.
   → New neck and heel, satin ends, feathered studio lights, no sprite.

## Migration: post-processing

`post.ts` (EffectComposer, half-float target, focus blur, finish pass) is removed. Its two useful parts moved: the
colour grade is in `tone.ts` (the renderer's custom tone mapping), the vignette and dither are in the stage shader.

## Migration: everything else that was replaced

| Was | Is now |
|---|---|
| Night ridge and aurora backdrop, `night-stage.jpg` | Studio backdrop in the stage shader; a CSS gradient where there is no WebGL |
| Fixed reflections on the can | A studio light that moves with the pointer and the scroll, on a damped spring (`liveLight.ts`) |
| `moments/zamzamPool.ts` | `moments/zamzamWater.ts`: the scroll raises the water; it refracts the frame behind it |
| Product hotspots, `setProductView`, `previewProductFlavor` | A facts list; `setProductTurn`; `switchFlavor` changes the can in place |
| Flat can pictures | `LitCan` and `CanRow`: renders of the 3D can under the same moving light (`useLamp.ts`) |
| One WebP per can | `CanShot`: AVIF in two widths, WebP as the fallback (`scripts/build-thumbs.mjs`) |
| Surface and emboss maps per flavor (16 files) | One pair per label layout (4 files; `labelTextures.ts`) |
| Stores in the menu | Hidden from the menu until there are stores to list; the page stays |

Loading order (`App.tsx`, `loader.css`): the scene takes its GPU context first, then the page's copy is drawn once,
invisibly, under the loader while the 3D materials compile. Gradients that first appear mid-scroll are avoided: each one
cost a first visit about 200 ms.

## Results (December 26, 2026)

Both builds measured the same way on the same day: local server, fresh browser with empty caches, NVIDIA Quadro T1000.
"Phone" is a 390x844 touch screen emulated on that computer, not a real phone. The first baseline above was taken under
heavier load.

| | Desktop before | Desktop after | Phone before | Phone after |
|---|---|---|---|---|
| Page ready | 9.0 s | 4.6 s | 7.6 s | 4.4 s |
| Longest freeze while loading | 6.6 s | 1.5 s | 4.9 s | 1.6 s |
| Slowest section while scrolling | 33 fps | 59 fps | 37 fps | 59 fps |
| Longest hitch while scrolling | 533 ms | 67 ms | 583 ms | 67 ms |
| Render resolution | 1x | 1.5x | 1x | 1.6x |

Single runs; the freeze varied between 0.8 and 1.6 s from run to run. Swiping between flavors in the phone hero still
drops some frames (slowest 5% at 33 ms). Still short of target: page ready (target 3 s) and the longest freeze (target 0.5 s; met only when the browser was
already open).

| Downloaded per page | Desktop before | Desktop after | Phone before | Phone after |
|---|---|---|---|---|
| Home | 4,638 KB | 4,093 KB | 4,079 KB | 3,509 KB |
| Shop | 1,239 KB | 1,054 KB | 412 KB | 362 KB |
| Product (peach) | 2,254 KB | 2,252 KB | 1,602 KB | 1,698 KB |
| Mix | 4,893 KB | 2,465 KB | 4,893 KB | 2,557 KB |
| About | 1,420 KB | 1,123 KB | 410 KB | 360 KB |

## Order

| Step | Work | Check |
|---|---|---|
| 1 | Engine: stage shader, compile before draw, direct rendering, sharpness, context-loss recovery | Freeze and fps against the baseline |
| 2 | The can: neck, ends, lighting | Screenshots at 1x, light and dark flavors |
| 3 | Hero and home scenes; popups off the hero | Screenshots of every section, desktop and phone |
| 4 | Product page: flavor switcher that changes the can in place, clean first screen | Desktop, phone, keyboard |
| 5 | Shop, mix, halal, bag, checkout, stores, about, privacy | Desktop, phone |
| 6 | Lint, typecheck, unit tests, build, end-to-end tests, before and after numbers | All pass |

## Owner decisions (not made here)

- Checkout does not send orders anywhere, and the newsletter form does not store addresses.
- Prices are placeholders.
- www.grizzlyenergy.pk has no DNS record, but the site names it as its main address.
- Missing: founder photo, halal certifier, full ingredient list, caffeine amount, list of stores.
