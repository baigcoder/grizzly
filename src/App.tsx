import React, { Suspense, lazy, useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { STORES } from './data/brand';
import { FLAVORS } from './data/flavors';
import { getProductBySlug } from './data/products';
import { applyHead } from './seo/applyHead';
import type { SceneManager } from './webgl/sceneManager';
import { Preloader } from './components/Preloader';
import { SiteHeader } from './components/SiteHeader';
import { MenuDrawer } from './components/MenuDrawer';
import { ChapterRail } from './components/ChapterRail';
import { DebugHud } from './components/DebugHud';
import { NOTICE_LAYOUT_EVENT } from './components/noticeLayout';
import { StageBackdrop } from './components/StageBackdrop';
import { Atmosphere } from './components/Atmosphere';
import { HeroCarousel } from './components/HeroCarousel';
import { ProfileSection } from './components/ProfileSection';
import { BenefitsSection } from './components/BenefitsSection';
import { ArgumentSection } from './components/ArgumentSection';
import { FullGammeSection } from './components/FullGammeSection';
import { FaqSection } from './components/FaqSection';
import { NewsletterFooter, SiteFooter } from './components/NewsletterFooter';
import { FallbackStage } from './components/FallbackStage';
import { ProductDetailPage } from './components/ProductDetailPage';
import { CartDrawer } from './components/CartDrawer';
import { NotFoundPage } from './components/NotFoundPage';
import { FlavorFinder } from './components/FlavorFinder';
import { PointerFX } from './components/PointerFX';
import { CookieNotice } from './components/CookieNotice';
import { LimitedTeaser } from './components/LimitedTeaser';
import { HomeReviews } from './components/HomeReviews';
import './styles/limited.css';
import type { MenuItem } from './components/MenuDrawer';
import { useCart } from './store/cart';
import { useSmoothScroll, prefersReducedMotion } from './hooks/useSmoothScroll';
import { useHomeScroll } from './hooks/useHomeScroll';
import { followScroll, hasScrollEngine } from './hooks/scrollClock';
import { useCanKeys } from './hooks/useCanKeys';
import { isLowPowerDevice, pickQuality, readDeviceSignals } from './webgl/devicePower';
import { scrollVar } from './hooks/scrollVar';
import { audioManager } from './audio/audioManager';
import { recoverFrom } from './recover';
import { LoadFailed } from './components/LoadFailed';
import { dropOpening, fillOpening, hasOpening, leaveOpening } from './opening';
import { STUDIO_FILE, versioned } from './data/assetVersion';

const pageLoaders: (() => Promise<unknown>)[] = [];

/**
 * A page in its own chunk. Once the chunk has arrived the page renders at once: plain React.lazy always shows its empty
 * fallback for a moment first, which the page cross-fade then caught as a blank flash.
 */
function page<P extends object>(load: () => Promise<ComponentType<P>>) {
  let Loaded: ComponentType<P> | null = null;
  const fetchPage = () => load().then((component) => ({ default: (Loaded = component) }));
  // the page is wanted now and its file is missing: get the new version of the site, or say so
  const Lazy = lazy(() =>
    fetchPage().catch(async (error) => {
      await recoverFrom(error);
      return { default: LoadFailed as unknown as ComponentType<P> };
    })
  ) as unknown as ComponentType<P>;
  pageLoaders.push(fetchPage);
  return function Page(props: P) {
    // a page that started on the lazy version keeps it, so it never remounts and loses what was typed
    const [View] = useState<ComponentType<P>>(() => Loaded ?? Lazy);
    return <View {...props} />;
  };
}

// Secondary routes load on demand (their own chunks), so the home story's first download stays small.
const CartPage = page(() => import('./components/CartPage').then((m) => m.CartPage));
const CheckoutPage = page(() => import('./components/CheckoutPage').then((m) => m.CheckoutPage));
const ShopPage = page(() => import('./components/ShopPage').then((m) => m.ShopPage));
const PackBuilder = page(() => import('./components/PackBuilder').then((m) => m.PackBuilder));
const HalalPage = page(() => import('./components/HalalPage').then((m) => m.HalalPage));
const LimitedPage = page(() => import('./components/LimitedPage').then((m) => m.LimitedPage));
const AboutPage = page(() => import('./components/AboutPage').then((m) => m.AboutPage));
const PrivacyPage = page(() => import('./components/PrivacyPage').then((m) => m.PrivacyPage));
const ReturnsPage = page(() => import('./components/PrivacyPage').then((m) => m.ReturnsPage));
const StoreLocator = page(() => import('./components/StoreLocator').then((m) => m.StoreLocator));

/**
 * Starts a download the 3D scene will make anyway, while the loader is up and the scene chunk is still arriving (the
 * texture transcoder and the first label used to wait until the scene was built). The responses land in the HTTP
 * cache (these files are cached for a month), where three's loaders find them.
 *
 * A plain fetch, not <link rel="preload">: browsers report preloads to extensions as type "other", and download
 * managers (Neat Download Manager among them) grab any "other" request whose extension is not a web page type, so
 * every visit popped a download of the .ktx2 label. Script fetches they leave alone (except audio and video).
 */
const warmed = new Set<string>();
function preloadForScene(href: string) {
  if (warmed.has(href)) return;
  warmed.add(href);
  void fetch(href, { credentials: 'same-origin' })
    .then((response) => response.arrayBuffer())
    .catch(() => undefined);
}

/** Home loader minimum: long enough for the mark to fill as a moment (the reference counts up visibly). */
const MIN_LOADER_MS = 1600;

/** Resolves after the browser has painted a frame (or after a short timeout in a hidden tab). */
const afterNextPaint = () =>
  new Promise<void>((resolve) => {
    const fallback = window.setTimeout(resolve, 400);
    requestAnimationFrame(() =>
      window.setTimeout(() => {
        window.clearTimeout(fallback);
        resolve();
      }, 0)
    );
  });
/** A product page only waits for the scene's first frame (its can), not for a cinematic. */
const PRODUCT_LOADER_MS = 250;

/**
 * Which loader a hard load of a route gets. Only the home story has the cinematic opening; a product page
 * holds a short, plain loader until its can is on screen; every other route (shop, bag, checkout, halal,
 * stores, privacy, 404) is plain content and never waits for the 3D scene.
 */
type LoaderMode = 'cinematic' | 'product' | 'none';
const loaderModeFor = (route: AppRoute): LoaderMode => (route.type === 'HOME' ? 'cinematic' : route.type === 'PRODUCT' ? 'product' : 'none');

export type AppRoute =
  | { type: 'HOME' }
  | { type: 'CART' }
  | { type: 'CHECKOUT' }
  | { type: 'SHOP' }
  | { type: 'MIX' }
  | { type: 'HALAL' }
  | { type: 'LIMITED' }
  | { type: 'ABOUT' }
  | { type: 'STORES' }
  | { type: 'PRIVACY' }
  | { type: 'RETURNS' }
  | { type: 'NOT_FOUND' }
  | { type: 'PRODUCT'; slug: string };

const STATIC_ROUTES: Record<string, AppRoute> = {
  '/': { type: 'HOME' },
  '/cart': { type: 'CART' },
  '/checkout': { type: 'CHECKOUT' },
  '/shop': { type: 'SHOP' },
  '/mix': { type: 'MIX' },
  '/halal-zamzam': { type: 'HALAL' },
  '/limited': { type: 'LIMITED' },
  '/about': { type: 'ABOUT' },
  '/stores': { type: 'STORES' },
  '/privacy': { type: 'PRIVACY' },
  '/returns': { type: 'RETURNS' },
};

function parseCurrentRoute(): AppRoute {
  if (typeof window === 'undefined') return { type: 'HOME' };
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (STATIC_ROUTES[path]) return STATIC_ROUTES[path];
  const product = path.match(/^\/products?\/([^/]+)$/);
  if (product) return { type: 'PRODUCT', slug: product[1] };
  return { type: 'NOT_FOUND' };
}

/**
 * Does this route need the 3D scene? The home story and product pages are the scene. The plain pages (shop, bag,
 * checkout, mix, halal, stores, privacy, 404) only use it as a backdrop, so phones skip it there: the buying funnel
 * loads no WebGL. If the visitor then opens the home page or a product, the scene is created on demand.
 */
/**
 * A route change as a short cross-fade (View Transitions) instead of a hard cut, where the browser supports it and
 * motion is allowed; the state update runs synchronously inside the transition so the new page is what gets captured.
 */
const withPageTransition = (update: () => void) => {
  const doc = document as Document & { startViewTransition?: (callback: () => void) => unknown };
  if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }
  doc.startViewTransition(() => flushSync(update));
};

const wantsScene = (route: AppRoute) => route.type === 'HOME' || route.type === 'PRODUCT' || route.type === 'MIX' || !isLowPowerDevice();

/** Scene mode per route: the home story, a single product can, or nothing (plain pages). */
const sceneRoute = (route: AppRoute) => (route.type === 'PRODUCT' ? 'PRODUCT' : route.type === 'HOME' ? 'HOME' : route.type === 'MIX' ? 'MIX' : 'PAGE');

function getInitialFlavorIndex(): number {
  if (typeof window === 'undefined') return 0;
  const slug = window.location.hash.toLowerCase().match(/(?:^|[#&])flavor=([^&]+)/)?.[1];
  const index = slug ? FLAVORS.findIndex((flavor) => flavor.id === slug) : -1;
  return index >= 0 ? index : 0;
}



const loadScene = () => import('./webgl/sceneManager');

/** Everything the scene's first frame needs, asked for at once: its code, the transcoder, the reflections and the labels
    of the cans it opens on (on the home page the centre can and its two neighbours). */
function warmScene(route: AppRoute) {
  const count = FLAVORS.length;
  const product = route.type === 'PRODUCT' ? FLAVORS.findIndex((flavor) => flavor.id === route.slug) : -1;
  const centre = product >= 0 ? product : getInitialFlavorIndex();
  const labels = route.type === 'HOME' ? [centre, (centre + 1) % count, (centre + count - 1) % count] : [centre];
  void loadScene().catch(() => undefined); // (the effect that builds the scene handles a failure)
  ['/basis/basis_transcoder.js', '/basis/basis_transcoder.wasm'].forEach(preloadForScene);
  if (isLowPowerDevice()) preloadForScene(versioned(STUDIO_FILE));
  labels.forEach((index) => preloadForScene(versioned(`/textures/grizzly/ktx2/${FLAVORS[index].id}-1k.ktx2`)));
}

// Before React has drawn anything: waiting for the page's first effects cost a phone half a second.
if (typeof window !== 'undefined' && wantsScene(parseCurrentRoute())) warmScene(parseCurrentRoute());

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneManagerRef = useRef<SceneManager | null>(null);

  const [isReady, setIsReady] = useState(false);
  /** The scene has its GPU context (html[data-scene-built]); until then the page under a loader is not drawn. */
  const [isSceneBuilt, setSceneBuilt] = useState(false);
  // ?debug=1: frame-rate readout for checks on real devices
  const [showDebugHud] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1');
  const [route, setRoute] = useState<AppRoute>(parseCurrentRoute);
  const [loaderMode] = useState<LoaderMode>(() => (typeof window === 'undefined' ? 'none' : loaderModeFor(parseCurrentRoute())));
  useEffect(() => {
    if (loaderMode === 'none') document.documentElement.dataset.loader = 'none';
  }, [loaderMode]);
  const [activeIndex, setActiveIndex] = useState<number>(getInitialFlavorIndex);
  const initialFlavorIndexRef = useRef(activeIndex);
  // Phones: the loader is already on screen, painted from the page's HTML (opening.ts).
  const [isPrepainted] = useState(() => loaderMode === 'cinematic' && hasOpening());
  useEffect(() => {
    if (!isPrepainted) dropOpening();
  }, [isPrepainted]);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isFinderOpen, setIsFinderOpen] = useState(false);
  const [webGlAvailable, setWebGlAvailable] = useState(true);
  // Once the scene has been wanted it stays (it is never torn down on navigation).
  const [sceneWanted, setSceneWanted] = useState(() => typeof window !== 'undefined' && wantsScene(parseCurrentRoute()));
  const [sceneUp, setSceneUp] = useState(false);

  const { isOpen: isCartOpen, toggleCart } = useCart();
  const isHome = route.type === 'HOME';
  // phones page one chapter per swipe from the hero to the lineup, then scroll freely (useSmoothScroll)
  // (the product page glides the same way, without chapters)
  const { scrollToElement, scrollToTop } = useSmoothScroll(
    (isHome || route.type === 'PRODUCT') && isReady,
    isHome ? '.home > .home-section:not(.faq)' : undefined,
    isHome && webGlAvailable,
    isHome ? '.home > .home-section' : undefined,
    isHome ? '#full-gamme' : undefined
  );
  const { scene, chapter, sectionIndex } = useHomeScroll(isHome, sceneManagerRef);
  useCanKeys(isHome ? 'HOME' : route.type === 'PRODUCT' ? 'PRODUCT' : 'OTHER', sceneManagerRef);

  const navigate = useCallback((targetUrl: string) => {
    const previous = parseCurrentRoute();
    window.history.pushState(null, '', targetUrl);
    const next = parseCurrentRoute();
    const sm = sceneManagerRef.current;
    // Coming back from a product: focus that flavor in the ring.
    if (previous.type === 'PRODUCT' && next.type === 'HOME') {
      const index = FLAVORS.findIndex((flavor) => flavor.id === previous.slug);
      if (index >= 0) {
        sm?.setInitialFlavor(index);
        setActiveIndex(index);
      }
    }
    // another flavor picked at the top of a product page: the can changes in place and the page stays where it is
    const inPlace = previous.type === 'PRODUCT' && next.type === 'PRODUCT' && window.scrollY < window.innerHeight * 0.6;
    const update = () => {
      setRoute(next);
      if (wantsScene(next)) setSceneWanted(true);
      sm?.setRoute(sceneRoute(next), next.type === 'PRODUCT' ? next.slug : undefined);
      if (!inPlace) scrollToTop();
    };
    // a new page fades in; a jump within the same page (a home section) stays instant
    if (inPlace) update();
    else if (previous.type !== next.type || (previous.type === 'PRODUCT' && next.type === 'PRODUCT')) withPageTransition(update);
    else update();
    const hash = new URL(targetUrl, window.location.origin).hash.slice(1);
    if (hash) {
      // Wait for the target route to render, then jump to the section.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'instant' }))
      );
    }
  }, [scrollToTop]);

  useEffect(() => {
    const onPopState = () => {
      const next = parseCurrentRoute();
      setRoute(next);
      if (wantsScene(next)) setSceneWanted(true);
      sceneManagerRef.current?.setRoute(sceneRoute(next), next.type === 'PRODUCT' ? next.slug : undefined);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // WebGL scene (client only), loaded as its own chunk so the page's text and UI paint first.
  // Falls back to the static stage when WebGL is unavailable or the chunk fails.
  useEffect(() => {
    if (!sceneWanted) {
      // Plain page on a phone: no scene, nothing to wait for.
      setIsReady(true);
      return;
    }
    const canvas = canvasRef.current;
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!canvas || !gl) {
      setWebGlAvailable(false);
      setIsReady(true);
      return;
    }

    let cancelled = false;
    let readyTimer = 0;
    let teardown: () => void = () => {};
    warmScene(parseCurrentRoute());
    performance.mark('grizzly:scene-import-start');
    loadScene()
      .catch(async (error) => {
        await recoverFrom(error);
        throw error; // still missing: the page goes on with pictures of the cans
      })
      .then(async ({ SceneManager, prepareSceneParts }) => {
        if (cancelled) return;
        performance.mark('grizzly:scene-import-end');
        // Let the loader and the page's first paint land before the (long) scene construction starts: the
        // text must never wait for WebGL.
        if (!isPrepainted) await afterNextPaint(); // (a prepainted loader has been on screen since the HTML arrived)
        await prepareSceneParts();
        if (cancelled) return;
        const sm = new SceneManager(canvas);
        performance.mark('grizzly:scene-created');
        document.documentElement.dataset.sceneBuilt = 'true';
        setSceneBuilt(true);
        sceneManagerRef.current = sm;
        // Reduced motion keeps the 3D scene but drops to the light tier, with no intro, spin or tilt.
        const quality = pickQuality(readDeviceSignals(prefersReducedMotion()));
        sm.reducedMotion = prefersReducedMotion();
        sm.setQuality(quality);
        document.documentElement.dataset.quality = quality;
        sm.onQualityChange = (level) => {
          document.documentElement.dataset.quality = level;
        };
        const initial = parseCurrentRoute();
        sm.setRoute(sceneRoute(initial), initial.type === 'PRODUCT' ? initial.slug : undefined);
        sm.setInitialFlavor(initialFlavorIndexRef.current);
        sm.setProductPack(packCountRef.current);
        sm.setMix(mixRef.current.size, mixRef.current.slots);
        sm.setMixStage(mixStageRef.current);
        // The cans are only held back for the loader's cinematic; a scene created later has no loader to release them.
        if (initial.type === 'HOME' && loaderMode === 'cinematic') sm.armIntro();
        // While the ring travels to a chosen flavor it passes the ones in between: those are not selections, so only
        // the flavor the ring is heading for becomes active (the slider announces the choice at once, not on arrival).
        const unsubscribe = sm.carousel.onChanged(({ index }) => {
          const heading = Math.round(sm.carousel.target / sm.carousel.spacing);
          if (index === ((heading % FLAVORS.length) + FLAVORS.length) % FLAVORS.length) setActiveIndex(index);
        });
        const markReady = () => {
          window.clearTimeout(readyTimer);
          performance.mark('grizzly:scene-first-frames');
          setSceneUp(true);
          setIsReady(true);
        };
        // Ready once the shaders are compiled, the first frame is drawn and the cans wear their labels, so the loader
        // never opens onto black cans or a hitch; after 7 s at the latest, so a slow link never locks anyone out.
        sm.onContextGone = () => setWebGlAvailable(false);
        readyTimer = window.setTimeout(markReady, 7000);
        void Promise.all([sm.warm, sm.labelled]).then(() => !cancelled && markReady());
        teardown = () => {
          unsubscribe();
          if (sceneManagerRef.current === sm) sceneManagerRef.current = null;
          sm.dispose();
        };
      })
      .catch(() => {
        if (cancelled) return;
        setWebGlAvailable(false);
        setIsReady(true);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(readyTimer);
      teardown();
    };
  }, [sceneWanted, loaderMode, isPrepainted]);

  // Once the first page is up and the browser is idle, fetch the other pages one by one, so opening one never waits.
  useEffect(() => {
    if (!isReady) return;
    let stopped = false;
    const next = (index: number) => {
      if (stopped || index >= pageLoaders.length) return;
      const run = () => void pageLoaders[index]().catch(() => undefined).then(() => next(index + 1));
      if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2000 });
      else setTimeout(run, 200);
    };
    const timer = window.setTimeout(() => next(0), 4000); // (after the hero's entrance)
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [isReady]);

  // Flavor drives the colour tokens ([data-flavor]) and a shareable hash.
  useEffect(() => {
    const flavor = FLAVORS[activeIndex % FLAVORS.length];
    const productFlavor = route.type === 'PRODUCT' ? getProductBySlug(route.slug)?.slug : undefined;
    document.documentElement.dataset.flavor = productFlavor ?? flavor.id;
    if (isHome && !/#(faq|newsletter|benefits)/i.test(window.location.hash)) {
      window.history.replaceState(null, '', `#flavor=${flavor.id}`);
    }
  }, [activeIndex, route, isHome]);

  // Title, description, canonical, Open Graph and JSON-LD per route (src/seo/meta.ts).
  useEffect(() => {
    applyHead(route);
  }, [route]);

  // Product page scroll: the can moves away with the hero on narrow screens, and lifts clear of the footer on wide ones.
  useEffect(() => {
    if (route.type !== 'PRODUCT') return;
    let frame = 0;
    // written on the pinned stage only (on <html> it re-styled the whole page every scroll frame)
    const exitVar = scrollVar('--pdp-exit', '.pdp-stage');
    let pageEnd = false;
    const place = (scrollY: number) => {
      const sm = sceneManagerRef.current;
      sm?.setProductScroll(scrollY / window.innerHeight);
      // The pinned can (and its hint) lift away as the full-width related flavors arrive: from their
      // top entering the screen until it is 40% up (it used to wait for the page's last 0.8 screens, so the can sat
      // over the related cards). Falls back to the page end when there is no related section.
      const related = document.querySelector('.pdp-section--related');
      const height = window.innerHeight;
      // the can turns with the page: front above the facts, its facts panel once they are at reading height
      const facts = document.querySelector('.pdp-section--facts');
      if (facts) sm?.setProductTurn((height * 0.96 - facts.getBoundingClientRect().top) / (height * 0.6));
      const exit = related
        ? Math.min(1, Math.max(0, (height - related.getBoundingClientRect().top) / (height * 0.6)))
        : Math.min(1, Math.max(0, 1 - (document.documentElement.scrollHeight - scrollY - height) / height / 0.8));
      sm?.setProductExit(exit);
      exitVar.set(exit.toFixed(3));
      if (exit > 0.35 !== pageEnd) {
        pageEnd = exit > 0.35;
        document.documentElement.toggleAttribute('data-pdp-end', pageEnd);
      }
    };
    const onScroll = () => {
      if (hasScrollEngine()) return; // it reports every move itself, below
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => place(window.scrollY));
    };
    place(window.scrollY);
    // smooth scrolling reports each move in its own frame, so the can never trails the page (scrollClock.ts)
    const unfollow = followScroll(place);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      unfollow();
      window.removeEventListener('scroll', onScroll);
      exitVar.clear();
      document.documentElement.removeAttribute('data-pdp-end');
    };
  }, [route]);

  // Narrow product pages: the can is framed inside the measured DOM stage, whatever its height is.
  useEffect(() => {
    if (route.type !== 'PRODUCT') return;
    let frame = 0;
    let observer: ResizeObserver | undefined;
    const measure = () => {
      const stage = document.querySelector<HTMLElement>('.pdp-stage');
      const sm = sceneManagerRef.current;
      if (!stage || !sm) return;
      const rect = stage.getBoundingClientRect();
      // the can fits below the header's dark fade (it runs over the stage's top), not under it: fitted to the whole
      // stage, its lid sat inside the header band on phones
      const header = document.querySelector('.site-header');
      const scrim = header ? parseFloat(getComputedStyle(header, '::before').height) || 0 : 0;
      const top = Math.max(rect.top, scrim + 6) + window.scrollY;
      const bottom = rect.bottom + window.scrollY;
      sm.setProductStage(window.innerWidth < 1024 ? { top, height: Math.max(120, bottom - top) } : null);
    };
    // The stage mounts with the page and the scene may still be loading: retry for a few frames.
    let tries = 0;
    const attach = () => {
      const stage = document.querySelector<HTMLElement>('.pdp-stage');
      if (stage && sceneManagerRef.current) {
        measure();
        observer = new ResizeObserver(measure);
        observer.observe(stage);
        return;
      }
      if (tries++ < 120) frame = requestAnimationFrame(attach);
    };
    attach();
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      sceneManagerRef.current?.setProductStage(null);
    };
  }, [route, sceneUp]);

  // Keep the focused hero can between the header logo and the flavor title at every viewport size.
  useEffect(() => {
    if (!isHome) return;
    const title = document.querySelector<HTMLElement>('.hero__title-wrap');
    if (!title) return;
    const update = () => {
      const top = title.getBoundingClientRect().top + window.scrollY;
      const logo = document.querySelector<HTMLElement>('.site-logo');
      sceneManagerRef.current?.setHeroSafeBottom(top, logo ? logo.getBoundingClientRect().bottom : 0);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(title);
    window.addEventListener('resize', update);
    // The storage notice lifts the HUD (the title moves without resizing), then drops it again when dismissed.
    window.addEventListener(NOTICE_LAYOUT_EVENT, update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener(NOTICE_LAYOUT_EVENT, update);
    };
  }, [isHome, isReady]);

  // The roar: once per visit, the first scroll away from the top.
  useEffect(() => {
    if (!isHome || !isReady) return;
    const onScroll = () => {
      if (window.scrollY < 24) return;
      window.removeEventListener('scroll', onScroll);
      sceneManagerRef.current?.roar();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isHome, isReady]);

  // Benefit chapters light one block of the can label in the flavor colour.
  useEffect(() => {
    sceneManagerRef.current?.setBenefitGlow(chapter);
  }, [chapter]);

  const selectFlavor = useCallback((index: number) => {
    sceneManagerRef.current?.carousel.goTo(index);
    setActiveIndex(index);
  }, []);

  const stepFlavor = useCallback((direction: 1 | -1) => {
    const sm = sceneManagerRef.current;
    if (sm) {
      if (direction > 0) sm.carousel.next();
      else sm.carousel.previous();
    } else {
      setActiveIndex((previous) => (previous + direction + FLAVORS.length) % FLAVORS.length);
    }
  }, []);

  const scrollToSection = useCallback(
    (sectionId: string) => {
      const element = document.getElementById(sectionId);
      if (!element) return;
      audioManager.lockNav();
      scrollToElement(element);
    },
    [scrollToElement]
  );

  // Stable callbacks: the sections and the chrome are memoised, so a change of chapter re-renders only what it changes.
  const goHome = useCallback(() => (isHome ? scrollToSection('gamme') : navigate('/')), [isHome, navigate, scrollToSection]);
  const goShop = useCallback(() => navigate('/shop'), [navigate]);
  const viewProduct = useCallback((slug: string) => navigate(`/products/${slug}`), [navigate]);
  const goToBenefit = useCallback((index: number) => scrollToSection(`benefits-${index + 1}`), [scrollToSection]);
  const previousFlavor = useCallback(() => stepFlavor(-1), [stepFlavor]);
  const nextFlavor = useCallback(() => stepFlavor(1), [stepFlavor]);
  const toggleMenu = useCallback(() => setIsMenuOpen((open) => !open), []);
  const openBag = useCallback(() => toggleCart(true), [toggleCart]);
  const closeBag = useCallback(() => toggleCart(false), [toggleCart]);
  const closeFinder = useCallback(() => setIsFinderOpen(false), []);

  const goToFooter = useCallback(() => scrollToSection('site-footer'), [scrollToSection]);

  const goToSection = useCallback(
    (sectionId: string) => (isHome ? scrollToSection(sectionId) : navigate(`/#${sectionId}`)),
    [isHome, navigate, scrollToSection]
  );

  const menuItems: MenuItem[] = [
    { key: 'home', href: '/', onSelect: () => (isHome ? scrollToSection('gamme') : navigate('/')) },
    { key: 'range', href: '/shop', onSelect: () => navigate('/shop') },
    { key: 'mix', href: '/mix', onSelect: () => navigate('/mix') },
    { key: 'limited', href: '/limited', onSelect: () => navigate('/limited') },
    { key: 'finder', href: '/#gamme', onSelect: () => setIsFinderOpen(true) },
    { key: 'halal', href: '/halal-zamzam', onSelect: () => navigate('/halal-zamzam') },
    // the store page joins the menu once there is a store to find (grizzly.json → stores.items)
    ...(STORES.length > 0 ? [{ key: 'stores' as const, href: '/stores', onSelect: () => navigate('/stores') }] : []),
    { key: 'about', href: '/about', onSelect: () => navigate('/about') },
    { key: 'benefits', href: '/#benefits-1', onSelect: () => goToSection('benefits-1'), minor: true },
    { key: 'faq', href: '/#FAQ', onSelect: () => goToSection('FAQ'), minor: true },
    { key: 'newsletter', href: '/#newsletter', onSelect: () => goToSection('newsletter'), minor: true },
    { key: 'privacy', href: '/privacy', onSelect: () => navigate('/privacy'), minor: true },
  ];

  // Where the visitor is now, for the menu's current marker: the route, or on the home page the section in view
  // (sections 2–5 are the benefit chapters, 8 the FAQ, 9 the newsletter).
  const menuActiveKey =
    route.type === 'SHOP' || route.type === 'PRODUCT'
      ? 'range'
      : route.type === 'MIX'
        ? 'mix'
        : route.type === 'HALAL'
          ? 'halal'
          : route.type === 'LIMITED'
            ? 'limited'
          : route.type === 'STORES'
            ? 'stores'
            : route.type === 'ABOUT'
              ? 'about'
            : route.type === 'PRIVACY'
              ? 'privacy'
            : isHome
              ? sectionIndex >= 9
                ? 'newsletter'
                : sectionIndex === 8
                  ? 'faq'
                  : sectionIndex >= 2 && sectionIndex <= 5
                    ? 'benefits'
                    : 'home'
              : undefined;

  // The finder recommends from anywhere: go home and spin the ring to the match.
  const handleRecommend = useCallback(
    (index: number) => {
      if (!isHome) navigate('/#gamme');
      requestAnimationFrame(() => selectFlavor(index));
    },
    [isHome, navigate, selectFlavor]
  );

  // While the loader is up, every chapter's copy is drawn once, invisibly, underneath it (loader.css). A browser builds
  // its own drawing programs the first time it meets a kind of shape or text; met mid-scroll, each one froze a first
  // visit for 200 to 400 ms. The scene goes first: asked for its GPU context behind that drawing, it blocked the page
  // for two seconds; after it, the drawing runs while the scene's own materials compile.
  const isRehearsing = isHome && isSceneBuilt && !isReady && loaderMode === 'cinematic';

  const handlePreloaderDone = useCallback(() => setIsReady(true), []);
  // stable, so the product page's pack effect runs only when the chosen pack changes
  // (remembered, so a scene built after the product page mounted still shows the chosen pack)
  const packCountRef = useRef(1);
  const handlePackChange = useCallback((count: number) => {
    packCountRef.current = count;
    sceneManagerRef.current?.setProductPack(count);
  }, []);
  // Mix your pack: the slots and the stage box go to the 3D pack (remembered, so a scene built after the page mounted
  // still shows the mix)
  const mixRef = useRef<{ size: number; slots: (string | null)[] }>({ size: 6, slots: [] });
  const mixStageRef = useRef<HTMLElement | null>(null);
  const handleMixChange = useCallback((size: number, slots: (string | null)[]) => {
    mixRef.current = { size, slots };
    sceneManagerRef.current?.setMix(size, slots);
  }, []);
  const handleMixStage = useCallback((element: HTMLElement | null) => {
    mixStageRef.current = element;
    sceneManagerRef.current?.setMixStage(element);
  }, []);
  const handlePreloaderLeave = useCallback(() => {
    leaveOpening();
    sceneManagerRef.current?.playIntro();
  }, []);
  const handleTilt = useCallback((x: number, y: number) => sceneManagerRef.current?.setDeviceTilt(x, y), []);
  const highlightBenefit = useCallback((index: number) => sceneManagerRef.current?.setBenefitGlow(index), []);

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      {loaderMode !== 'none' && (
        <Preloader
          isReady={isReady}
          onDone={handlePreloaderDone}
          onLeave={handlePreloaderLeave}
          prepainted={isPrepainted}
          onFill={fillOpening}
          minDurationMs={loaderMode === 'product' ? PRODUCT_LOADER_MS : MIN_LOADER_MS}
        />
      )}

      {(!webGlAvailable || !sceneWanted) && (
        <>
          <StageBackdrop scene={isHome ? scene : route.type === 'PRODUCT' ? 'flavor' : 'faq'} flavorLines={isHome ? [FLAVORS[activeIndex % FLAVORS.length].line1, FLAVORS[activeIndex % FLAVORS.length].line2] : []} />
          <Atmosphere
            scene={isHome ? scene : 'page'}
            flavorSlug={FLAVORS[activeIndex % FLAVORS.length].id}
            accentToken={FLAVORS[activeIndex % FLAVORS.length].accentToken}
          />
        </>
      )}

      {webGlAvailable && sceneWanted ? (
        <canvas
          ref={canvasRef}
          className="webgl-canvas"
          role="img"
          aria-label={`Grizzly Energy cans in a dark studio: ${FLAVORS.map((flavor) => flavor.name).join(', ')}. Everything shown here is also written on the page.`}
        />
      ) : (
        <FallbackStage activeIndex={activeIndex} showCan={!sceneWanted ? false : true} />
      )}
      {/* plain pages: a calm studio backdrop over the canvas (the halal story in dawn gold) */}
      {!isHome && route.type !== 'PRODUCT' && !(route.type === 'MIX' && webGlAvailable && sceneWanted) && (
        <div className="page-backdrop" data-variant={route.type === 'HALAL' ? 'halal' : undefined} aria-hidden="true" />
      )}

      {isHome && isReady && <ChapterRail active={sectionIndex} onJump={scrollToSection} />}

      <SiteHeader
        isMenuOpen={isMenuOpen}
        onToggleMenu={toggleMenu}
        onNavigateHome={goHome}
        onOpenBag={openBag}
        onShop={goShop}
      />
      <MenuDrawer isOpen={isMenuOpen} onClose={() => setIsMenuOpen(false)} items={menuItems} onContact={goToFooter} activeKey={menuActiveKey} canSlug={FLAVORS[activeIndex % FLAVORS.length].id} />
      <FlavorFinder isOpen={isFinderOpen} onClose={closeFinder} onRecommend={handleRecommend} />

      <CartDrawer isOpen={isCartOpen} onClose={closeBag} onNavigate={navigate} />

      {route.type === 'CART' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><CartPage onNavigate={navigate} /></Suspense>
        </main>
      ) : route.type === 'CHECKOUT' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><CheckoutPage onNavigate={navigate} /></Suspense>
        </main>
      ) : route.type === 'SHOP' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><ShopPage onNavigate={navigate} /></Suspense>
        </main>
      ) : route.type === 'MIX' ? (
        <main id="main" className="page">
          <Suspense fallback={null}>
            <PackBuilder onNavigate={navigate} show3d={webGlAvailable && sceneWanted} onMixChange={handleMixChange} onStage={handleMixStage} />
          </Suspense>
        </main>
      ) : route.type === 'LIMITED' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><LimitedPage onNavigate={navigate} /></Suspense>
        </main>
      ) : route.type === 'HALAL' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><HalalPage onNavigate={navigate} /></Suspense>
        </main>
      ) : route.type === 'ABOUT' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><AboutPage onNavigate={navigate} /></Suspense>
        </main>
      ) : route.type === 'PRIVACY' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><PrivacyPage /></Suspense>
        </main>
      ) : route.type === 'RETURNS' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><ReturnsPage /></Suspense>
        </main>
      ) : route.type === 'STORES' ? (
        <main id="main" className="page">
          <Suspense fallback={null}><StoreLocator onNavigate={navigate} /></Suspense>
        </main>
      ) : route.type === 'NOT_FOUND' ? (
        <main id="main" className="page">
          <NotFoundPage onNavigate={navigate} />
        </main>
      ) : route.type === 'PRODUCT' ? (
        <main id="main" className="page page--product">
          <ProductDetailPage
            slug={route.slug}
            onNavigate={navigate}
            onRotate={(dx, dy) => sceneManagerRef.current?.rotateProduct(dx, dy)}
            onFling={(vx) => sceneManagerRef.current?.flingProduct(vx)}
            onPackChange={handlePackChange}
            onHighlightBenefit={highlightBenefit}
            isWebglAvailable={webGlAvailable}
          />
        </main>
      ) : (
        <main id="main" className="home">
          <HeroCarousel
            activeIndex={activeIndex}
            isActive={scene === 'hero'}
            onSelectFlavor={selectFlavor}
            onPrev={previousFlavor}
            onNext={nextFlavor}
          />
          <ProfileSection activeIndex={activeIndex} isActive={scene === 'flavor' || isRehearsing} onViewDetails={viewProduct} />
          <BenefitsSection
            activeChapter={chapter}
            isRehearsing={isRehearsing}
            showRail={scene === 'flavor' || scene === 'benefit' || isRehearsing}
            onNavigateChapter={goToBenefit}
          />
          <ArgumentSection isActive={scene === 'argument'} />
          <FullGammeSection isActive={scene === 'lineup' || isRehearsing} onShop={goShop} />
          <HomeReviews />
          <FaqSection isActive={sectionIndex >= 8} />
          <NewsletterFooter onNavigate={navigate} />
        </main>
      )}
      <SiteFooter onNavigate={navigate} />
      {/* The loop segment: the scene returns to the hero here, then the page wraps to the top (useSmoothScroll). */}
      {isHome && (
        <div id="loop" className="home-loop" aria-hidden="true">
          <p className="home-loop__cue">
            <span>Keep scrolling</span>
            <span className="home-loop__cue-line" />
            <span>back to the start</span>
          </p>
        </div>
      )}
      <PointerFX onTilt={handleTilt} />
      {showDebugHud && <DebugHud />}
      <CookieNotice isReady={isReady} />
      <LimitedTeaser isActive={isHome && isReady && scene === 'lineup'} onNavigate={navigate} />
      {/* shown by CSS only on a phone held sideways (chrome.css): the home story is staged for an upright screen */}
      {isHome && (
        <p className="rotate-notice display" role="status">
          Turn your phone upright
        </p>
      )}
    </>
  );
};
