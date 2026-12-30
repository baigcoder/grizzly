import { useCallback, useEffect, useRef } from 'react';
import type Lenis from 'lenis';
import type Snap from 'lenis/snap';
import { swipeAxis } from './swipeAxis';
import { glideCurve, notifyScroll, runScrollStep, setScrollStep } from './scrollClock';

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Lenis smooth scrolling (native scroll position, so anchors, keyboard and
 * assistive tech keep working). Inertial (lerp) rather than fixed-duration, so a
 * flick glides and slows like a physical page. A light snap only settles a page
 * that comes to rest very near a chapter start, after a pause, so it never grabs
 * the scroll mid-gesture (desktop only). On touch screens Lenis drives the finger too (syncTouch), as the reference
 * does. Disabled under prefers-reduced-motion.
 *
 * `wrapAtEnd`: when a downward scroll reaches the very bottom of the page (the home loop segment, which renders the same
 * frame as the hero), the page wraps to the top, as in the reference. Only with Lenis (never under reduced motion).
 */
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutSine = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
/** The loop's glide from the footer back to the hero frame (s). */
const LOOP_GLIDE = 2.6;
/** After the loop wraps to the hero, wheel input is ignored until then, so one flick's tail does not page on. */
let wheelQuietUntil = 0;
/** One chapter per swipe: the reference's glide to the next chapter top. */
const PAGE_DURATION = 1.5;
/** A vertical drag shorter than this (CSS px) settles back on the chapter it started on. */
const PAGE_THRESHOLD = 24;
/** While dragging, the page follows the finger at this share of its travel... */
const FOLLOW = 0.5;
/** ...up to this share of a screen either way. */
const FOLLOW_REACH = 0.45;

/**
 * Phone paging, as in the reference: from the hero to `lastPageSelector`, a vertical swipe moves the page with the
 * finger part of the way, and on release it glides exactly one chapter on (or back), about a second, ease-out, so
 * every swipe lands the can and its copy squarely on the next step; a swipe during a glide queues the next chapter. A short drag returns to the chapter it started on; a sideways one is left to the
 * carousel and can turns. Past the last paged chapter (FAQ, footer) the page scrolls freely under the finger again.
 */
const excluded = (target: EventTarget | null) =>
  target instanceof Element && target.closest('.site-menu, .drawer, .flavor-slider') !== null;

/** Chapter tops, the chapter nearest the scroll position, and whether it lies in the paged run (hero → last page). */
function measurePages(lenis: Lenis, pageSelector: string, lastPageSelector?: string, lastOffset = 0) {
  const pages = Array.from(document.querySelectorAll<HTMLElement>(pageSelector));
  const last = (lastPageSelector ? pages.findIndex((page) => page.matches(lastPageSelector)) : pages.length - 1) + lastOffset;
  const tops = pages.map((page) => page.getBoundingClientRect().top + window.scrollY);
  const position = lenis.animatedScroll;
  let anchor = 0;
  tops.forEach((top, index) => {
    if (Math.abs(top - position) < Math.abs(tops[anchor] - position)) anchor = index;
  });
  return { tops, anchor, paged: last >= 0 && anchor <= last };
}

function startTouchPaging(lenis: Lenis, pageSelector: string, lastPageSelector?: string) {
  let startX = 0;
  let startY = 0;
  let anchor = 0;
  let origin = 0; // the page's scroll position when the finger came down
  let axis: 0 | 1 | 2 = 0; // 0 undecided, 1 sideways, 2 vertical
  let active = false;
  let tops: number[] = [];
  // the glide in flight: a swipe during it counts from where it is heading, so two quick swipes move two chapters
  let glideTarget = -1;
  let glideUntil = 0;
  // the page's own speed under the finger (px/ms, signed), so the glide can take over from it
  let speed = 0;
  let lastY = 0;
  let lastMoveAt = 0;

  const glideTo = (index: number) => {
    const travel = tops[index] - lenis.animatedScroll;
    const distance = Math.abs(travel);
    const chapter = Math.max(1, window.innerHeight);
    // quicker for the rest of a short way: 0.55 s for a nudge, the reference's 1.5 s for a whole chapter
    const duration = 0.55 + (PAGE_DURATION - 0.55) * Math.min(1, distance / chapter);
    glideTarget = index;
    glideUntil = performance.now() + duration * 1000;
    // a flick launches as the reference does; a slow drag carries on at the finger's pace and gathers speed from there
    const launch = distance > 1 ? (speed * Math.sign(travel) * duration * 1000) / distance : 3;
    lenis.scrollTo(tops[index], { duration, easing: glideCurve(launch), force: true });
  };

  const onStart = (event: TouchEvent) => {
    active = false;
    axis = 0;
    if (event.touches.length !== 1 || excluded(event.target)) return;
    const measured = measurePages(lenis, pageSelector, lastPageSelector);
    tops = measured.tops;
    anchor = performance.now() < glideUntil && glideTarget >= 0 ? glideTarget : measured.anchor;
    active = measured.paged || (performance.now() < glideUntil && glideTarget >= 0);
    origin = lenis.animatedScroll;
    startX = event.touches[0].clientX;
    startY = event.touches[0].clientY;
    speed = 0;
  };

  // capture: decides before Lenis's own handler. The page follows the finger at half its travel (capped at about half
  // a chapter), so a swipe answers at once; on release it glides to the chapter. (Frozen under the finger until the
  // release, it read as a phone that would not scroll, then a late jump.)
  const onMove = (event: TouchEvent) => {
    if (!active) return;
    const touch = event.touches[0];
    if (axis === 0) {
      const read = swipeAxis(touch.clientX - startX, touch.clientY - startY);
      if (read) {
        axis = read === 'x' ? 1 : 2;
        startY = touch.clientY; // the page starts to follow from here, without a jump
        lastY = startY;
        lastMoveAt = event.timeStamp;
      } else if (event.cancelable) event.preventDefault(); // undecided: the browser must not start a scroll of its own
    }
    if (axis === 2) {
      if (event.cancelable) event.preventDefault();
      lenis.stop();
      const elapsed = event.timeStamp - lastMoveAt;
      if (elapsed > 0) {
        speed += (((lastY - touch.clientY) * FOLLOW) / elapsed - speed) * Math.min(1, elapsed / 40); // steadied over ~40 ms
        lastY = touch.clientY;
        lastMoveAt = event.timeStamp;
      }
      const reach = window.innerHeight * FOLLOW_REACH;
      const offset = Math.max(-reach, Math.min(reach, (startY - touch.clientY) * FOLLOW));
      lenis.scrollTo(origin + offset, { immediate: true, force: true });
    }
  };

  // registered after Lenis, so Lenis (stopped) adds no coast of its own before the glide starts
  const onEnd = (event: TouchEvent) => {
    if (!active) return;
    if (axis !== 2) {
      active = false;
      // A tap stops Lenis mid-glide: settle on the chapter it was heading for instead of freezing between two.
      if (axis === 0 && Math.abs(lenis.animatedScroll - tops[anchor]) > 4) glideTo(anchor);
      return;
    }
    active = false;
    const endY = event.changedTouches[0]?.clientY ?? startY;
    const delta = endY - startY;
    const target = Math.max(0, Math.min(tops.length - 1, Math.abs(delta) > PAGE_THRESHOLD ? anchor + (delta < 0 ? 1 : -1) : anchor));
    lenis.start();
    if (event.timeStamp - lastMoveAt > 90) speed = 0; // the finger rested before it lifted
    glideTo(target);
  };

  const onCancel = () => {
    if (active && axis === 2) {
      lenis.start();
      glideTo(anchor);
    }
    active = false;
  };

  window.addEventListener('touchstart', onStart, { passive: true });
  window.addEventListener('touchmove', onMove, { passive: false, capture: true });
  window.addEventListener('touchend', onEnd, { passive: true });
  window.addEventListener('touchcancel', onCancel, { passive: true });
  return () => {
    window.removeEventListener('touchstart', onStart);
    window.removeEventListener('touchmove', onMove, { capture: true });
    window.removeEventListener('touchend', onEnd);
    window.removeEventListener('touchcancel', onCancel);
  };
}

/** Chapters the reference lingers on (leaving the hero, the flavor intro, the last benefit and the tagline): slower. */
const SLOW_PAGES = [0, 1, 5, 6];
/** After a wheel glide, trackpad momentum still arriving is ignored this long (ms), so one flick moves one chapter. */
const WHEEL_COOLDOWN = 220;

/**
 * Desktop paging, as in the reference: from the hero to `lastPageSelector`, one wheel step glides exactly one chapter
 * (1.5 s on the slow chapters, 1 s otherwise, ease-out) and further wheel input waits until it lands. Past the last
 * paged chapter the wheel scrolls smoothly again. Menus and drawers, sideways wheels and ctrl-zoom are left alone.
 */
function startWheelPaging(lenis: Lenis, pageSelector: string, lastPageSelector?: string) {
  let lockedUntil = 0;
  // capture: decides before Lenis's own wheel listener, which it silences for paged steps
  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || excluded(event.target) || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    // the reference pages the wheel one chapter less far than a swipe (from the tagline on, the wheel scrolls freely)
    const { tops, anchor, paged } = measurePages(lenis, pageSelector, lastPageSelector, -1);
    if (!paged) return;
    const direction = Math.sign(event.deltaY);
    const target = Math.max(0, Math.min(tops.length - 1, anchor + direction));
    // scrolling up out of the run's first chapter, or a no-op, falls through to normal scrolling
    if (target === anchor && direction < 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const now = performance.now();
    if (now < wheelQuietUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (now < lockedUntil || Math.abs(event.deltaY) < 4 || target === anchor) return;
    const duration = SLOW_PAGES.includes(anchor) ? PAGE_DURATION : 1;
    lockedUntil = now + duration * 1000 + WHEEL_COOLDOWN;
    lenis.scrollTo(tops[target], { duration, easing: easeOutCubic, lock: true });
  };
  window.addEventListener('wheel', onWheel, { passive: false, capture: true });
  return () => window.removeEventListener('wheel', onWheel, { capture: true });
}

export function useSmoothScroll(
  enabled: boolean,
  snapSelector?: string,
  wrapAtEnd = false,
  pageSelector?: string,
  lastPageSelector?: string
) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (!enabled || prefersReducedMotion()) return;
    // Lenis is for the pages with a 3D can that moves with the scroll (home, product): it loads as its own chunk when
    // one of them needs it, never on shop, bag or checkout.
    let cancelled = false;
    let cleanup: () => void = () => {};
    void Promise.all([import('lenis'), import('lenis/snap')]).then(([{ default: LenisCtor }, { default: SnapCtor }]) => {
      if (cancelled) return;
      const touch = window.matchMedia('(pointer: coarse)').matches;
      // Touch: Lenis owns the finger as in the reference (syncTouch). The page tracks the finger 1:1, then a flick
      // coasts with weight (velocity^1.7, eased at 0.075) instead of the phone's native fling, and the 3D scene, the
      // pinned copy and the page move on the same frame instead of the canvas trailing a compositor scroll.
      // A gesture that starts sideways (hero carousel, turning a can) is locked to that axis and never scrolls.
      let axis: 'x' | 'y' | null = null;
      let travelX = 0;
      let travelY = 0;
      const lenis = new LenisCtor({
        lerp: 0.075,
        wheelMultiplier: 0.9,
        touchMultiplier: 1,
        smoothWheel: true,
        syncTouch: touch,
        syncTouchLerp: 0.075,
        touchInertiaExponent: 1.7,
        // the menu and drawers scroll themselves; the flavor slider is dragged sideways
        prevent: (node) => node.classList.contains('site-menu') || node.classList.contains('drawer') || node.classList.contains('flavor-slider'),
        virtualScroll: ({ deltaX, deltaY, event }) => {
          if (!event.type.startsWith('touch')) return true;
          if (event.type === 'touchstart') {
            axis = null;
            travelX = 0;
            travelY = 0;
            return true;
          }
          if (axis === null) {
            travelX += deltaX;
            travelY += deltaY;
            axis = swipeAxis(travelX, travelY);
          }
          return axis !== 'x';
        },
      });
      lenisRef.current = lenis;
      // the 3D scene may ask for this frame's scroll first (scrollClock.ts)
      setScrollStep((time) => lenis.raf(time));
      // Everything that follows the scroll is placed just before the page itself moves: moving the page makes the browser
      // settle its styles, so values written first share that one pass, and written after it they cost a second one.
      const engine = lenis as unknown as { setScroll: (scroll: number) => void };
      const move = engine.setScroll.bind(lenis);
      engine.setScroll = (scroll) => {
        notifyScroll(scroll);
        move(scroll);
      };
      lenis.on('scroll', (instance: Lenis) => notifyScroll(instance.scroll)); // native moves (keyboard, anchors)
      let frame = 0;
      const loop = (time: number) => {
        runScrollStep(time);
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);

      let snap: Snap | null = null;
      // No snap on touch screens: it waited for the native momentum to end and then pulled the page with its own
      // 1.2 s animation, which fought the finger and read as lag. A flick ends where its own coast takes it.
      if (snapSelector && !touch) {
        snap = new SnapCtor(lenis, {
          type: 'proximity',
          distanceThreshold: '14%',
          duration: 1.2,
          easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
          debounce: 320,
        });
        snap.addElements(Array.from(document.querySelectorAll<HTMLElement>(snapSelector)), { align: 'start' });
      }
      const stopPaging = !pageSelector
        ? null
        : touch
          ? window.innerWidth < 1024
            ? startTouchPaging(lenis, pageSelector, lastPageSelector)
            : null
          : startWheelPaging(lenis, pageSelector, lastPageSelector);
      if (wrapAtEnd) {
        let wrapping = false;
        let gliding = false;
        const root = document.documentElement;
        // where the glide into the loop screen begins, measured again only when the page's length changes: reading it (even
        // just window.innerHeight) on every scroll frame made the browser lay the page out twice per frame
        let loopFrom = 0;
        let loopLimit = -1;
        lenis.on('scroll', (instance: Lenis) => {
          if (wrapping || instance.direction !== 1 || instance.limit <= 0) return;
          // Into the loop screen, the page finishes the journey itself: one eased glide to the end while the footer
          // steps aside and the scene sweeps the can back into the hero ring, then the wrap. (Left to the visitor,
          // a scroll that stopped short of the very last pixel never wrapped, and the can hung over the footer.)
          const loop = document.getElementById('loop');
          if (!gliding && loop && instance.scroll < instance.limit - 2) {
            if (loopLimit !== instance.limit) {
              loopLimit = instance.limit;
              loopFrom = loop.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.75;
            }
            if (instance.scroll > loopFrom) {
              gliding = true;
              root.dataset.looping = '';
              instance.scrollTo(instance.limit, { duration: LOOP_GLIDE, easing: easeInOutSine, lock: true, force: true });
            }
            return;
          }
          if (instance.scroll < instance.limit - 2) return;
          wrapping = true;
          wheelQuietUntil = performance.now() + 900;
          instance.scrollTo(0, { immediate: true, force: true });
          requestAnimationFrame(() => {
            wrapping = false;
            gliding = false;
            delete root.dataset.looping;
          });
        });
      }
      cleanup = () => {
        cancelAnimationFrame(frame);
        setScrollStep(null);
        stopPaging?.();
        snap?.destroy();
        lenis.destroy();
        lenisRef.current = null;
      };
    });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [enabled, snapSelector, wrapAtEnd, pageSelector, lastPageSelector]);

  /** Scrolls to an element, smoothly when Lenis is active. */
  const scrollToElement = (element: HTMLElement) => {
    if (lenisRef.current) {
      // The footer stops at the bottom of the screen: any further and the home page carries on into its loop, back to the top.
      const offset = element.id === 'site-footer' ? Math.min(0, element.offsetHeight - window.innerHeight) : 0;
      lenisRef.current.scrollTo(element, { duration: 1.4, offset });
    } else {
      element.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  };

  /** Jumps to the top at once, also in the middle of a glide (which would otherwise carry on from the old place). */
  const scrollToTop = useCallback(() => {
    if (lenisRef.current) lenisRef.current.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  return { lenisRef, scrollToElement, scrollToTop };
}
