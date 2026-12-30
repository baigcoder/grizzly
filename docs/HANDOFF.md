# Handoff (December 26, 2026)

Start here if you are picking this project up in a new session or account. It says what the client asked for, where the
work stands, what is still wrong, and how to check your own changes.

**First message to paste in the new account:**

> Read `docs/HANDOFF.md` and `docs/EXECUTION_PLAN.md` in F:\grizzly-main\grizzly-latest, then continue with the open
> issues in order. Measure before and after each fix, and show me the result in the browser.

## 1. Where things stand

- The redesign is merged into `main` and live at https://grizzly-new.vercel.app since December 26. A push to `main`
  publishes; any other branch gets a private preview on Vercel.
- Every page is redesigned: home, product, shop, mix, limited, halal, about, stores, privacy, bag, checkout, 404, menu.
- Before the latest work went out: lint and types clean, 40 of 40 unit tests, 122 of 122
  browser tests. Afterwards, on the live site: 10 pages open, an unknown address gives the 404 page, no errors on home.

**What changed on December 29 and 30 (published December 30)**

- **Adding to the bag shows it.** A can flies from the tapped button to the header bag (0.6 s), the bag pops, and an
  "Added to bag" card names the flavor and pack (`flyToBag.ts`). The product page adds at once; it used to wait 0.32 s,
  and on phones the can started from a button that was off the screen. Reduced motion shows the card only.
- **Phones light the cans like desktop.** They skipped the brushed-metal reflection, which made hard stripes and black
  and white logo edges. Same material everywhere now (`canModel.ts`); lamps that are off are skipped to pay for it
  (`liveLight.ts`).
- **The cans move with the page.** Page and 3D scene share one clock (`scrollClock.ts`): in simulated swipes the cans
  trailed the page by 75 to 122 px at worst, now 0. A swipe's glide starts at the finger's speed.
- **Full audit: 14 pages, 7 widths, English and Urdu, every panel opened.** Fixed: the menu's Contact looped back to the
  top of home; bag lines were pushed out of place by a hidden `<source>` tag; on 320 px phones the mix button went blank
  after adding and "Strawberry" was cut off; the menu's can touched "Halal and Zamzam"; Urdu put full stops, numbers, the
  close button and the nutrition columns on the wrong side. `tests/e2e/audit-fixes.spec.ts` keeps them fixed.
- **www.grizzlyenergy.pk is plain text in the footer** until the domain works (it does not resolve). It is still the
  address in the page metadata and sitemap.
- **Speed.** The background fruit, bubbles and splash animated on every page, seen or not: paused where hidden, the shop
  scrolls at 59 frames a second on a simulated budget phone (was 50 to 52). The Zamzam word's font is 1.7 KB (was 98).
  Measured on the Intel chip of the laptop, 6x slower processor, 1.6 Mbps: home opens after 7 to 8 s on a first visit (loader gone at 9 to 10),
  4 s on a repeat visit, and scrolls at about 38 to 50 frames a second. Normal phones and computers hold 59 to 60.
- **Sound.** The four cues of the reference site (another can, the dive out of the hero, each benefit chapter, taps) were
  measured there and made again in code at about the same length, pitch and loudness, at the same moments; no file of
  theirs is used. The constant background hum and the whoosh between other chapters are gone, as the reference has
  neither. Our own can opening and growl stay. Sound is still off until the visitor taps the speaker in the header.
- **Can ends.** The lid has real depth, a scored opening, a rivet and a curled ring-pull; what is pressed or printed on
  both ends is drawn in `src/webgl/canEnds.ts`. The base carries a QR code (the address on the label) and a sample date
  and lot. Each flavor's label has a true EAN-13 from GS1's in-store range, marked SAMPLE: put the real numbers in
  `BARCODES` in `scripts/build-flat-labels.mjs`, then run it with `--install`, `build-ktx2.mjs --albedo`, resize the three
  limited labels, and bump `ART_VERSION`.
- **Zamzam wording.** The can says "Added Zamzam water", the site says "Pure Zamzam water". The label script keeps the
  can's words; the client should choose one.
- **Updates.** If a file is missing while a new version goes live, `public/recover.js` fetches the page and its files
  afresh and reloads (twice at most in two minutes); after that the page shows "This page didn’t load" with Try again.
- **Shop page.** One switch (1, 6, 12, 24 cans) sets the pack for every can; prices and savings follow `commerce.packs` in
  `grizzly.json`. Add becomes a − 1 + stepper. A line counts down to free delivery, and limited cans carry a label.
  Opening a flavor still starts at its own default pack, not the one chosen in the shop.
- **Small text and links on phones.** Nothing under 11.5 px; flavor links are 44 px wide on 360 px screens.

**What changed on December 26, newest first**

- **Can pictures and the About page.** The "lamp" strip laid over every can picture read as a grey line down the can:
  removed on every page. The About bear has its own side (above the title on phones), so it is never cut or under the
  title. Below 1024 px the header's Shop button is left out (it sat on the logo on tablets); Shop is in the menu.
- **Phones open on the logo loader, then the hero (replaces the picture of the can).** The client saw no loader on a
  phone and a lag as the hero appeared: the picture jumped onto the live can while the page mounted its controls. The
  logo is now in the home page's HTML (`openingHtml` in `staticPage.ts`, `src/opening.ts`, `loader.css`), there with the
  first paint. When the scene is ready it fills to the top while the header, controls and scroll engine mount behind it,
  and it leaves only once frames are steady (`Preloader.tsx`). Labels that can wait load after the entrance
  (`afterIntro` in `sceneManager.ts`). Simulated phone, processor slowed 4 times, old and new
  builds run in turn: longest freeze of the reveal 0.1 s (was 0.3 to 0.6 s). Single dropped frames are not fewer there
  (21 to 33, was 17 to 25: the centre can now rises too); at full processor speed there are none. The loader stays about 0.5 to 0.9 s after the scene is ready. Test: `tests/e2e/loader-phone.spec.ts`.
  Unused since: `scripts/build-opening.mjs`, `src/data/openingBackdrop.json`, `public/brand/opening/can.webp`.
- **Less to wait for on a phone.** It opens once the three visible cans have their labels (it waited for all eight), the
  reflections come from a 102 KB file (`scripts/build-studio.mjs`; remake it when the lights in `studioEnv.ts` change),
  and the scene's downloads start before React draws (`warmScene`).
  Simulated phone, processor slowed 4 times, 9 Mbps: can on screen after 0.7 s (was 4.2 s), usable after about 3.6 to 3.9 s
  (was 4.2 s); at 3 Mbps 1.6 s (was 6.0 s) and 5.1 s (was 6.0 s).
- **First swipe.** The scroll's CSS variables are no longer inherited (`@property` in `home.css`; 30 elements were
  restyled on every frame), the sections are memoised, and the close-up label no longer starts loading on first touch.
- **Phones draw far less for the same look.** The client reported lag on a real Android phone (Chrome). Cans use about 70%
  fewer triangles (`setHandheldDetail`), the backdrop is drawn after the cans (`stage.ts`), one faint light and the
  body's anisotropy are dropped, and the sharpness is chosen once under the loader by timing a can (`fitPixelRatio`).
  Nothing heavy runs mid-swipe: label swaps, resizes and pack building wait for a still screen (`whenStill`,
  `preparePacks`). The loader's logo fills with CSS transforms, so it moves while the scene is built.
  Simulated phone, processor slowed 4 times: swipes 37-53 fps before, 52-60 after; longest gap in the end loop 0.8 s
  before, 0.07 s after. **Still to be confirmed on the client's phone.**
- **Phone swipes are strict.** An up or down swipe, even a slanted one, never turns the can or moves the ring; each one
  moves exactly one chapter. Only a clearly sideways swipe on the hero changes the flavor. One rule decides this for the
  page and the 3D together: `src/hooks/swipeAxis.ts`. On phones the benefit camera leans less (`benefitPhone`).
- **The end flows back to the start** as one movement tied to the scroll (`loopProgress`, `LOOP_CUT` in
  `sceneManager.ts`): the row lifts out, the studio stands empty, the hero ring rises and stops where the page begins.
- **Pages open without a freeze.** Packs are built and compiled ahead of use (`preparePacks`), page code is fetched when
  the browser is idle (`page()` in `App.tsx`), and the Limited cans prepare off the page's thread (`canViewer.ts`).
- **Zamzam is quiet.** The water effect, its sound and the seal in that chapter are gone: زمزم in gold, "Pure Zamzam"
  and one line of text (`moments/zamzamLight.ts`). See request 7 below before touching it.
- **Menu:** a three-line icon at every size, with every main page in the list.
- **Metal:** narrower, brighter studio lights with dark between them and glossier ink (`studioEnv.ts`, `CAN_FINISH`); the
  can pictures were rendered again to match, and the product can stands clear of the storage notice.

Opening pages on a simulated phone (390 x 844, processor slowed 3 times):

| | Before | Live, December 26 |
|---|---|---|
| Longest freeze opening Mix | 0.92 s | 0.15 s |
| Slow frames (over 34 ms) opening a product | 13 | 2 |
| Slow frames changing flavor | 10 | 1 |

To render the pictures: dev server on port 5173, `node scripts/thumb-receiver.mjs 8`, open `/scripts/thumb-studio.html`,
then `node scripts/build-thumbs.mjs`.

## 2. What the client wants (their requests, in short)

1. As good as https://www.ciaoenergy.com: sharp, smooth, professional. Match how it moves and is lit. **Do not copy its
   look, parts, text or files.**
2. A can that looks like real metal, with reflections, under a light that moves in real time.
3. A good hero background and smooth light movement.
4. The same scroll feel everywhere, and a packing animation on the product page lit like the hero.
5. The menu pages in the same look.
6. Phones: nothing overlaps. Swiping is strict: the can never moves sideways, and each swipe shows the next feature
   clearly and smoothly.
7. Zamzam is sacred, so show it with respect: **no water, waves, bubbles or other effects.** Only the name, the words
   "pure Zamzam" and one simple line. (An earlier version raised water around the can; the client rejected it.)
8. Compressed images with no visible loss, and no stutter. Always compare before and now.
9. Reaching the end returns to the start in one smooth, impressive movement, with no jump.
10. Opening a page never lags.

## 3. Open issues, most important first

Issues 3 to 9 were measured before the latest work and not measured again: check the numbers first.

| # | Issue | What is known | Where to start |
|---|---|---|---|
| 1 | Not tried on a real phone, or in Safari or Firefox | Everything was checked in Chrome on one Windows laptop; "phone" was simulated | A real iPhone and Android phone: hero swipe, chapters, product turn, mix |
| 2 | Most pages still hitch once, 0.1 to 0.25 s, as they open on a slowed phone | It is not the cross-fade: turning that off changed nothing | `scripts/qa/nav.mjs 390 844` |
| 3 | Page ready takes 4.1 to 5 s (target 3 s) | The loader itself stays at least 1.6 s (`MIN_LOADER_MS`, `App.tsx`) | `scripts/qa/profile.mjs`, then `warmUp()` in `sceneManager.ts` |
| 4 | The page freezes 0.8 to 1.6 s under the loader (target 0.5 s; 2.1 s seen with other work running) | The page waits for its GPU context while the browser starts its graphics. Under 0.5 s when the browser was already open | `App.tsx` (`isSceneBuilt`), `loader.css` |
| 5 | Swiping between flavors in the phone hero drops frames | Slowest 5% of frames take 33 ms, everywhere else 17 ms | `scripts/qa/swipe.mjs`; the hero draws the most cans at once |
| 6 | One 50 to 70 ms hitch between the flavor and first benefit chapters (section 2.6) | Not the 3D programs or textures: those counts do not change there | `scripts/qa/trace.mjs`, `scripts/qa/cold.mjs` |
| 7 | Home still downloads 3.5 MB (phone) to 4.1 MB (desktop) | About 2.4 to 3 MB of it is can labels | `labelTextures.ts`, `streamLabels()` in `sceneManager.ts` |
| 8 | The phone product page is 96 KB heavier than before | It shows all eight flavors as pictures | `ProductDetailPage.tsx`, flavor row |
| 9 | A can picture once showed its light before the can on the phone shop | Seen in one screenshot, never reproduced. The likely cause is fixed (`decoding="sync"` in `LitCan.tsx`) | Watch for it |

## 4. Waiting for the owner (do not invent these)

- **Ordering is built but closed.** The owner said "not yet" to creating the database (2026-12-26). To open it: create a
  Supabase project, run `supabase/migrations/`, set `ORDERS_URL` and `ORDERS_KEY` (publishable key) on the host, add the
  project's address to `connect-src` in both `public/_headers` and `vercel.json`, and send one test order. Until then
  checkout says ordering isn't open. Prices live in the site and in the `shop_config` row: change both.
- The newsletter form stores nothing. It needs a real service.
- Prices are placeholders, and the site says so on purpose.
- www.grizzlyenergy.pk was not connected to any website, but the site names it as its main address.
- **"Pure Zamzam" is now a public claim**, worded by the client. The source and the amount per can are still marked "to
  confirm" in `src/data/grizzly.json`. The can's label still says "Added Zamzam water", to match the printed can.
- The Urdu words in the menu need a check by a native reader.
- Urdu covers the menu, flavor names and a few headings only. Product, bag, checkout and reading pages are still English.
- No contact email, phone or social links: the menu's Contact leads to a footer without any contact details.
- The papers behind the claims go in `src/data/grizzly.json` → `proof` (files in `public/proof/`). The site says "halal",
  not "halal certified", until the certifier, number and certificate are filled in. The printed can art still says certified.
- Returns are 7 days, unopened (owner's choice). Not decided: who pays return postage, and how and when refunds are paid.
- Missing: founder photo, halal certifier, full ingredient list, caffeine amount, list of stores.

## 5. Run it

```powershell
npm run dev
```

For a real check, build and serve the finished version (http://localhost:4173):

```powershell
npm run build
```

```powershell
npx vite preview --port 4173 --strictPort
```

Do not rebuild while tests or measurements are using that address: they read the same `dist` folder.

## 6. Check your work

Always: `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`. Then, with the build served on 4173:

| Question | Command |
|---|---|
| Do the browser tests pass? (about 6 minutes; split it by file name if needed) | `npx playwright test -c scripts/qa/playwright.gpu.config.mjs` |
| How fast is it? | `node scripts/qa/measure.mjs http://localhost:4173 .tmp/desktop 1440 900 1`, and `.tmp/phone 390 844 3` |
| Where does it stutter on a first visit? | `node scripts/qa/cold.mjs http://localhost:4173 1440 900 6` |
| Do phone swipes work, and are they smooth? | `node scripts/qa/swipe.mjs http://localhost:4173` |
| Does opening a page lag? | `node scripts/qa/nav.mjs 390 844`, and `1440 900` |
| Does anything overlap? | `node scripts/qa/audit.mjs http://localhost:4173 390 844` (also 360, 768, 1024) |
| How heavy is each page? | `node scripts/qa/bytes.mjs http://localhost:4173 m` |
| How does it look? | `node scripts/qa/look.mjs http://localhost:4173 .tmp/home "0,1,2,5,7"` and `node scripts/qa/pages.mjs http://localhost:4173 .tmp/pages m` |

Plain `npx playwright test` needs Playwright's own browser, which is not installed here: nearly every test then fails
at once. Use the command above, which uses the installed Chrome.

Make the `.tmp` folder first; git ignores it. Look at the screenshots, not only the numbers.

To compare with the old site, build commit `ea91b28` in another folder and serve it on another port. It needs its own
copy of the code, so check the disk space first.

## 7. How the new parts fit together

- `src/webgl/sceneManager.ts`: the one 3D scene behind every page. `tone.ts` colour, `stage.ts` studio backdrop,
  `studioEnv.ts` reflections, `liveLight.ts` the moving lamp, `packDisplay.ts` packs,
  `moments/zamzamLight.ts` the quiet Zamzam chapter.
- `src/App.tsx`: routes, and the loading order. The 3D takes its GPU context first; then the page's text is drawn once,
  invisibly, under the loader while the 3D materials compile.
- `src/components/LitCan.tsx`, `CanShot.tsx` and `src/hooks/useLamp.ts`: can pictures on the plain pages, lit by the same
  moving light. The pictures come from `scripts/build-thumbs.mjs`; raise `ART_VERSION` when they change.
- `src/styles/pages.css`: the plain pages. `home.css`, `shop.css`, `chrome.css`, `loader.css`: what their names say.

## 8. Learned the hard way

- **A gradient that first appears mid-scroll stalls a first visit by about 200 ms.** Use a flat colour, or have it drawn
  under the loader (end of `loader.css`).
- **Test stutter in a fresh browser every time.** A second run in the same browser hides it.
- Never draw a 3D frame before its materials are compiled. That was the old eight-second freeze.
- **Two readers of one finger must share one rule.** The page and the 3D each guessed the swipe's direction, so a slanted
  swipe did both things. Test swipes slanted, not only straight.
- A colour variable that fades on the whole page restyles everything on every frame: touch screens fade in 5 steps
  (`tokens.css`).
- Measure alone. Another heavy program changes the numbers.
- If git says "dubious ownership", put `-c safe.directory=F:/grizzly-main/grizzly-latest` after `git` in that command.
- Drive F: had about 1 GB free. Keep large temporary files on C:.

## 9. Which documents to trust

1. The project rules, in this order: `RULES.md`, `AGENTS.md`, `PRD.md`, `ARCHITECTUE.md`, `DESIGN.md`. They still say
   "Ciao Energy" in places; the brand is Grizzly Energy.
2. This file, then `EXECUTION_PLAN.md` (what was replaced, results) and `REDESIGN_PLAN.md` (design direction).
3. `SITE_FIX_PLAN.md` is the audit of the old site. The other reports in `docs/` describe older versions.
