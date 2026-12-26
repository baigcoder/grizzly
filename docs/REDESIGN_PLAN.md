# Grizzly redesign plan

Goal: a new design for the whole site, scroll motion as smooth as ciaoenergy.com, and a can that looks like a real,
sharp, metal can on every page. This is the working plan. `SITE_FIX_PLAN.md` holds the audit behind it.

Rule for the reference: match how it *moves* and how well it is lit. Do not copy its look, parts, text or files.

---

## 1. Why the can looks fake today

Code references are to the live version (`ea91b28`).

| What you see | Cause | Fix |
|---|---|---|
| Soft, blurry label | On a normal (1x) screen the scene draws at 1x, and the 4K label is only allowed on high-density screens (`wantsDetail4k`, ratio 1.25 or more). On a 2x screen the same label is crisp | Draw at 1.5x on 1x screens when the GPU can hold it; allow the 4K label for the main can on every capable desktop |
| Jagged edge and white specks on the rim | Very bright, very thin rim highlights that edge smoothing cannot average | Limit highlight brightness before smoothing; give the rim a real rounded edge that is wide enough to draw |
| Looks like a tube with a cap | The body is a straight cylinder. The curved shoulder is only about 1.6% of the height, and the label stops in a hard line | Model a real slim can: longer curved neck, rolled rim, base curve, one continuous surface |
| Colour looks like paint, not metal | Ink is set to about half metal, half plastic, then adjusted by brightness and saturation tricks per flavor | Build it as a real can is made: bare aluminium, tinted see-through ink, clear varnish on top |
| Reflections look empty | The can reflects a few plain white rectangles made in code | Light it with a real studio image (HDR) that has soft edges and falloff |
| Base looks like a CD | Turning marks and stretched highlights are too strong | Smooth satin dome with one bright ring |
| Fog ball on the lid | A glow picture placed in front of the can | Delete it |
| Can floats, no weight | No contact shadow or bounce light | Soft contact shadow, floor reflection, flavor colour bounced onto the base |

## 2. The new can

**Model (Blender, exported as one small .glb):** real 250 ml slim proportions, curved neck, rolled rim, recessed lid with
an opening score line, a proper pull tab with rivet, domed base. Fine detail baked into a normal map so the mesh stays light.

**Material, in layers:**
1. Aluminium: fully metal, light vertical brushing.
2. Ink: tints the metal. Bear, wordmark and "250 ML" stay bare silver.
3. White and black print: solid, not metal, so small text stays readable.
4. Varnish: thin clear coat, slightly uneven, so reflections are not computer-perfect.
5. Raised print on the bear and wordmark, kept subtle.

**Light:** one long soft light on the left, a thin edge light on the right, a small top light on the lid, dark
everywhere else. Metal looks like metal because of the dark areas between lights.

**Optional, close-up only:** fine cold-water beads on the product page. Added only if it holds the speed target.

**Accepted when:**
- "NATURALLY FLAVORED" and the halal seal can be read on the hero can at 1440x900 on a 1x screen.
- No stair-steps or white specks on the rim.
- Side by side with a photo of a real printed can, the highlight, neck and rim behave the same way.
- All 8 flavors pass, including the two hardest: Falsa Frost (dark) and Mango Fuego (bright).

## 3. New design direction: "Cold Metal"

The world comes from the can itself: brushed aluminium, mountain ridges from the label, cold air.

- **Place:** a dark studio with a wet black stone floor. A faint mountain ridge, taken from the label art, sits at the
  horizon. No spaceship rings (that is Ciao's idea).
- **Colour:** near-black and aluminium grey. The flavor colour appears only as light: on the floor, behind the can, on
  the metal. Blue stops being the default colour of every page.
- **Type:** keep the heavy italic for flavor names and one headline per screen. Everything else in Geist, no wide
  letter-spaced labels, nothing under 12 px.
- **Layout:** one idea per screen. The can owns the middle; text sits in one fixed column that never crosses the label.
- **Buttons:** one solid button per screen, brushed-metal edge, no glow.
- **Removed:** corner brackets, side tick marks, glow around buttons, diagonal stripes on cards, popups on the hero.

## 4. Scroll, scene by scene (home)

Engine rules, measured from the reference: one wheel step or swipe moves one scene; 1.5 s for big moves, 1.0 s between
benefits; fast start and soft landing; the 3D follows the scroll exactly, with no second delay. Ours already does this.
What is missing is speed and better staging.

| # | Scene | What the can does | Text |
|---|---|---|---|
| 1 | Hero | Ring of cans, centre can leaning about 12 degrees, side cans dark and tumbled. Drag or arrows spin the ring; each can swings and settles | Flavor name, slider |
| 2 | Dive | Centre can rolls toward you and fills the frame; side cans sweep past the camera and leave | Name slides to the text column |
| 3-5 | Three benefits | Can turns to its back label and slides up a step each time; a soft spotlight rests on one block; camera tilts one way, then the other | One benefit each |
| 6 | Zamzam | Light warms to dawn, still water below. Kept, toned down | Zamzam copy |
| 7 | Tagline | Can turns front, camera pulls back, light sweeps across the metal | "Fuel your wild side" behind the can |
| 8 | Range | All 8 cans fall into one tight diagonal row, landing one after another | Shop button |
| 9 | FAQ and sign-up | Row lifts out of the top; plain readable page, first question visible at once | Questions, form |
| 10 | Loop | Cans drop back into the ring and the page continues from the hero | - |

**Can physics:** every can has weight. When the ring moves, cans lean back, swing past and settle, each slightly after
its neighbour. A flick swings up to about 8 degrees (4 today, and only on one can). Landing gives one small dip.

**Phones:** same story, one swipe per scene. The can takes the top 55% of the screen and text the bottom, so copy never
sits on the label.

**Reduced motion:** scenes cross-fade; no swing, no camera moves.

## 5. Product page: every choice animates

**Today:** changing pack size does animate (the pack builds itself) and is worth keeping. Flavor cannot be changed at all
at the top of the page. The only way is "Try another flavor" at the bottom, which opens a new page. Code for a live label
change exists (`previewProductFlavor`) but nothing uses it.

| You choose | What happens | Time |
|---|---|---|
| Flavor | Can spins once; the new label wipes round the metal as it turns; floor and edge light change colour with it; name, price and text swap in place; address updates without a reload | 0.9 s |
| Flavor (hover) | Can turns slightly and the light hints at the new colour | 0.25 s |
| 6 cans | Five more cans drop in and rock; the clip presses down | 1.2 s |
| 12 or 24 cans | Tray folds up, cans drop in by row, film shrinks tight | 1.6 s |
| Back to 1 can | Pack lifts away, main can returns | 0.7 s |
| Quantity | Can gives a small nudge; price rolls | 0.2 s |
| Add to bag | Can dips, a copy flies to the bag icon, the count ticks | 0.8 s |
| Drag | Can turns with your hand, keeps spinning, slows with weight | free |
| Scroll to facts | Can turns to its nutrition side and the matching rows light up | scroll |

A new choice always interrupts the old animation, so fast clicking never queues or breaks. The flavor row sits directly
under the name, always visible, on phones too.

**Layout:** can on the left at about 80% of the height; name, flavors, pack, price and one button on the right, all on
the first screen. "Share poster" and the facts move below.

## 6. Other pages

| Page | New design | Motion |
|---|---|---|
| Shop | 8 large cans on a dark shelf, two rows of four; name, price and a real Add button under each | Can turns on hover and its flavor light comes up; opening a product carries the same can to its page |
| Mix your pack | Tray in the centre from the first screen, flavors along one side | Chosen can drops into its slot; tap to lift it out |
| Limited | Keep the big colour panels, one per drop | Each panel locks while its can turns |
| About | Story in three short parts with real photos | Quiet text reveal only |
| Halal and Zamzam | Uses the Zamzam dawn scene; seal and facts first | Light rises once |
| Stores | Hide from the menu until there are stores | - |
| Bag, checkout | Plain, fast, no 3D, order summary with can images | Items slide in and out |
| 404, privacy | Keep; apply the new type and spacing | - |

Pages change by cross-fade, except shop to product, where the can travels.

## 7. Speed targets

| | Now (this laptop) | Target |
|---|---|---|
| Longest freeze while loading | about 10 s | under 0.5 s |
| Hero visible and usable | about 11 s | under 3 s |
| Scroll, hero to flavor | 26 fps | 45 fps or more (reference: 39) |
| Slowest 5% of frames | 74 ms | under 33 ms |

How: remove the night-scenery code from the background shader; never draw before shaders are ready; side cans use a
simpler material; one floor reflection, only where it is seen; bake what does not move. Sharpness is the last thing to
drop on slow devices, not the first.

If realism and speed conflict, the main can keeps full quality and side cans, floor and background give way.

## 8. Order of work

| Step | Work | You approve |
|---|---|---|
| 0 | Update this folder to the live code, new branch | - |
| 1 | Fix the 10 s freeze; delete fog ball, bear shards and hero popups | - |
| 2 | **The can:** model, layered material, studio light, sharpness. Shown on a plain test page, turning, in 3 flavors | **Yes: does it look real?** |
| 3 | **Hero and dive** in the new design, desktop and phone | **Yes: is this the look?** |
| 4 | Remaining home scenes and can physics | Yes |
| 5 | Product page with all choice animations | Yes |
| 6 | Shop, mix, limited | Yes |
| 7 | About, halal, bag, checkout, the rest | Yes |
| 8 | Phone pass, slow-device pass, accessibility, full tests, deploy | Yes, before it goes live |

Steps 2 and 3 come first on purpose: every other page depends on them, so changes there are cheap now and costly later.

After every step: lint, typecheck, unit and end-to-end tests, build, the same timings as the audit, and screenshots at
1440, 1920, 1024 and 390 px.

## 9. Needed from the owner

- Two or three phone photos of a real printed can, if one exists (best guide for the metal and ink). Not blocking.
- Real prices, and whether the site should take orders now or say "coming soon".
- The domain: www.grizzlyenergy.pk has no DNS record, but the site names it as its main address.
- A founder photo and a few real photos for About.
