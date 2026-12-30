import * as THREE from 'three';
import { FLAVORS } from '../data/flavors';
import { LABEL } from '../data/brand';
import { audioManager } from '../audio/audioManager';
import { SATIN_GLOSS, createCanMesh, disposeCanMaterials, getCanSurface, setCanFocus, setCanAccent, setCanFinish } from './canModel';
import { disposeCanGeometry, getCanGeometry, setHandheldDetail } from './canGeometry';
import { LabelTextures } from './labelTextures';
import { STUDIO_FILE, versioned } from '../data/assetVersion';
import { createStudioEnvironments, loadStudioFile, type StudioEnvironments } from './studioEnv';
import { Stage, type StageParams } from './stage';
import { applyTone } from './tone';
import { enableStudioTurn, studioTurn } from './liveLight';
import { FloorReflections } from './reflections';
import { Scene3DData } from '../types';
import { CAROUSEL_CONFIG } from './sceneManagerConfig';
import { PROFILE_PHONE, benefitPhone, SCENE_SEQUENCE, SCENE_STATES, SceneMode, SceneStateConfig } from './sceneStates';
import type { SceneMoment } from './moments/types';
import { FlavorLetters } from './moments/flavorLetters';
import { RoarMoment } from './moments/roar';
import { GhostText } from './moments/ghostText';
import { ZamzamLight } from './moments/zamzamLight';
import { CanCrack } from './moments/canCrack';
import { PackDisplay } from './packDisplay';
import { CAN } from './canDimensions';
import { MOTION_RATE, damp } from './motionVocabulary';
import { CanPhysics } from './canPhysics';
import { SCENE_COLOR } from './palette';
import { runScrollStep } from '../hooks/scrollClock';
import { isLowPowerDevice, readDeviceSignals, wantsRichCan } from './devicePower';
import { NOTICE_LAYOUT_EVENT } from '../components/noticeLayout';
import { swipeAxis } from '../hooks/swipeAxis';

export { CAROUSEL_CONFIG };
export type { SceneMode, SceneStateConfig };

/** UV rects (u0, v0, u1, v1) of the four benefit blocks on the label's side panel (grizzly.json). */
const LINEUP_PHONE_LIFT = 0.9;
/** Phones: the drawing time one frame may take, and the lowest density a can still looks crisp at. */
const PHONE_FRAME_MS = 11;
const PHONE_MIN_RATIO = 1.5;
/** Where the loop's empty studio lets the camera change place (see loopProgress). */
const LOOP_CUT = 0.56;
/** Blended across the loop; everything else changes at the cut. */
const LOOP_BLENDED = new Set(['glow', 'field', 'studio', 'camRotX']);
const ZAMZAM_GOLD = new THREE.Color(0xf2c879);
const ZAMZAM_LIGHT = new THREE.Color(0xf3e2bd);
const BENEFIT_GLOW_RECTS = LABEL.benefitBlocks.map(([u0, v0, u1, v1]) => new THREE.Vector4(u0, v0, u1, v1));

/** Product page framing (same lens as the home scene). */
const PRODUCT_CAMERA = { x: 0, y: 0, z: 29, fov: 20 };
// Whole can in the left column, lid to base with breathing room; a gentle, premium lean.
// (x is recomputed per frame from the aspect, so the can sits in the middle of the stage column at any width)
// rotY −0.35: the label's front art (u ≈ 0.556) faces the camera, as in the hero (+0.3 showed the nutrition side)
const PRODUCT_POSE = { x: -3.3, y: 0.3, z: 0, scale: 1.7, rotX: 0.08, rotY: -0.35, rotZ: 0.11 };
/** Where the can's centre sits across the frame on wide screens (0 left edge, 1 right edge): the stage column's middle. */
const PRODUCT_STAGE_CENTRE = 0.285;
const PRODUCT_POSE_NARROW = { x: 0, y: 1.6, z: 0, scale: 1.1, rotX: 0.08, rotY: -0.35, rotZ: 0.14 };

/** Two cans of every flavor in the hero ring and the finale row (a multiple of the flavor count keeps the ring even). */
const CAN_COUNT = FLAVORS.length * 2;
/**
 * On-screen height of the tilted desktop hero can per unit of scale, in world units (lid to base with its lean and the
 * step toward the camera). Was 5.0, which left about a sixth of the space between the header and the title unused.
 * Measured at the can's original 4.415-unit height and scaled with the real height, so taller ends (END_STRETCH)
 * stay framed instead of pushing the lid into the header logo.
 */
const CAN_TOTAL = CAN.shellHeight + CAN.topHeight + CAN.bottomHeight;
const HERO_CAN_SPAN = 4.55 * (CAN_TOTAL / 4.415);
/** Centre → base of the tilted hero can per unit of scale (2.175 at the original 0.245 base). */
const HERO_BASE_DROP = 2.175 + (CAN.bottomHeight - 0.245);
const wrap = (value: number, min: number, max: number) => {
  const range = max - min;
  return ((((value - min) % range) + range) % range) + min;
};
const smooth = (t: number) => t * t * (3 - 2 * t);

export type QualityLevel = 'HIGH' | 'MEDIUM' | 'LOW';

/** Builds the can's shape ahead of the scene, in its own turn, so the page gets a breath in between. */
export async function prepareSceneParts() {
  if (isLowPowerDevice()) {
    setHandheldDetail();
    // the reflections come ready-made; a slow link does not hold the scene up for them (they are then drawn here)
    await Promise.race([loadStudioFile(versioned(STUDIO_FILE)), new Promise((resolve) => window.setTimeout(resolve, 1500))]);
  }
  getCanGeometry();
  await new Promise((resolve) => window.setTimeout(resolve, 0));
}

export class SceneManager {
  public currentMode: SceneMode = 'hero-carousel';
  public canvas: HTMLCanvasElement;
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;

  public cans: THREE.Group[] = [];
  public keyLight!: THREE.DirectionalLight;
  public rimLight!: THREE.DirectionalLight;
  public fillLight!: THREE.DirectionalLight;
  public hemiLight!: THREE.HemisphereLight;
  /** Lights the domed can bottoms seen in the hero ring; dimmed elsewhere so the base rim never glares. */
  private baseFill!: THREE.DirectionalLight;
  /** One-off strobe (the roar, flavor glint). */
  public flashLight!: THREE.DirectionalLight;

  private labels!: LabelTextures;
  private stage!: Stage;
  private reflections: FloorReflections | null = null;
  public moments: SceneMoment[] = [];
  private roarMoment!: RoarMoment;

  /** Stage parameters, rewritten every frame; moments may add to them before rendering. */
  public readonly stageParams: StageParams = {
    time: 0,
    aspect: 1,
    horizon: 0.4,
    accent: new THREE.Color(),
    accentPrev: new THREE.Color(),
    wipe: 1,
    wipeOrigin: new THREE.Vector2(0.5, 0.5),
    field: 0,
    studio: 0,
    burst: 0,
    burstPos: new THREE.Vector2(0.5, 0.5),
    flash: 0,
    glow: 1,
    glowPos: new THREE.Vector2(0.5, 0.4),
  };
  /** Per-frame pose offsets for the featured can, added by moments and the pick-up (reset every frame). */
  public readonly featuredOffset = { rotX: 0, posY: 0, posZ: 0, scale: 1 };
  /** Per-frame effects set by moments (reset to zero at the start of every frame). */
  public readonly fx = { flash: 0, burst: 0, burstPos: new THREE.Vector2(0.5, 0.5) };

  // Pointer position projected to world space at z=0 (hover proximity)
  private pointerLightTarget = { x: 0, y: 0, z: 4 };

  // Benefit label glow (one block at a time, damped in the render loop)
  private benefitGlowIndex = -1;
  private benefitGlowStrength = 0;
  private readonly glowColor = new THREE.Color();
  private readonly rimBase = new THREE.Color(SCENE_COLOR.rim);
  private readonly rimTint = new THREE.Color();

  // Per-can hover proximity state (smooth damped, outside React render)
  private canHoverInfluence: Float32Array = new Float32Array(0);
  /** What the cans reflect: the label its soft studio, the aluminium ends a crisper one. Rebuilt after a lost context. */
  private environments!: StudioEnvironments;
  private canIdlePhase: Float32Array = new Float32Array(0);
  /** Weight and liquid slosh of each can (canPhysics.ts), and the ring's motion that drives it. */
  private canPhysics = new CanPhysics(CAN_COUNT);
  private canCarrier = new Float32Array(CAN_COUNT * 5);
  private lastHoverAudioTime = 0;
  private lastHoveredCanIndex = -1;

  // Direct canvas pointer interaction & raycasting
  public onHeroCanClicked?: () => void;
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private isPointerDown = false;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private lastDragX = 0;
  private lastDragY = 0;
  private lastDragTime = 0;
  /** Smoothed drag speed (px per ms), for the fling on release. */
  private dragVelocityX = 0;
  private dragVelocityY = 0;
  /** Pick-up: a press-and-hold on the centre hero can lifts it out of the ring to be turned freely. */
  private pickTimer = -1;
  private picked = false;
  private pickBlend = 0;
  private pressedCan = -1;
  private crack!: CanCrack;

  // State
  public isLowPower = false;
  /** Weak handhelds only: the can without clear coat or emboss (isLowPower alone is every phone and tablet). */
  private cheapCan = false;
  public quality: QualityLevel = 'HIGH';
  public contextLost = false;
  public isRunning = true;
  private reqId: number | null = null;
  private lastTime = 0;
  private carouselVelocity = 0;

  public carousel = {
    spacing: CAROUSEL_CONFIG.spacing,
    target: 0,
    position: 0,
    index: 0,
    lastIndex: 0,
    getRounded: () => Math.round(this.carousel.target / this.carousel.spacing) * this.carousel.spacing,
    getIndex: (wrapped = true) => {
      const idx = Math.round(this.carousel.position / this.carousel.spacing);
      if (wrapped) {
        const count = FLAVORS.length;
        return ((idx % count) + count) % count;
      }
      return idx;
    },
    goTo: (index: number) => {
      const count = FLAVORS.length;
      const current = Math.round(this.carousel.target / this.carousel.spacing);
      const currentWrapped = ((current % count) + count) % count;
      let delta = ((index % count) + count) % count - currentWrapped;
      if (delta > count / 2) delta -= count;
      if (delta < -count / 2) delta += count;
      this.carousel.target = (current + delta) * this.carousel.spacing;
    },
    previous: () => {
      this.carousel.target -= this.carousel.spacing;
    },
    next: () => {
      this.carousel.target += this.carousel.spacing;
    },
    listeners: new Set<(e: { index: number; previous: number }) => void>(),
    onChanged: (cb: (e: { index: number; previous: number }) => void) => {
      this.carousel.listeners.add(cb);
      return () => this.carousel.listeners.delete(cb);
    },
  };

  public pointer = { x: 0, y: 0, smoothX: 0, smoothY: 0 };
  private readonly windVector = new THREE.Vector2();

  /** Pointer offset from the screen centre as a gentle wind (world units); zero for reduced motion. */
  public pointerWind(): THREE.Vector2 {
    if (this.reducedMotion) return this.windVector.set(0, 0);
    return this.windVector.set(this.pointer.smoothX / Math.max(window.innerWidth, 1), -this.pointer.smoothY / Math.max(window.innerHeight, 1));
  }

  /**
   * The master timeline tweens `timelineData`; every frame it is copied into `data`, which moments
   * may adjust for that frame only (so a moment never leaves residue in the timeline).
   */
  private timelineData!: Scene3DData;
  public data: Scene3DData = {
    camPosX: 0, camPosY: 0, camPosZ: 29, camRotX: 0, camRotY: 0, camRotZ: 0, fov: 20,
    canScale: 1.2, canPosX: 0, canPosY: 0, canPosZ: 0, canRotX: 0, canRotY: 0, canRotZ: 0, canSpin: 0,
    spacing: 1, wave: 1, swirl: 0, pointerInfluence: 0.15, labelDim: 0,
    floorY: -3.6, reflect: 1, glow: 1, field: 0, studio: 0,
  };

  public routeMode: 'HOME' | 'PRODUCT' | 'PAGE' | 'MIX' = 'HOME';
  public activeProductIndex = 0;
  private productScroll = 0;
  /** Narrow product pose fitted to the measured DOM stage (null until measured, and on wide screens). */
  private narrowPose: typeof PRODUCT_POSE_NARROW | null = null;
  private readonly widePose = { ...PRODUCT_POSE };
  /** Share of the frame height the storage notice takes from the product can's foot, and its eased value. */
  private noticeCover = 0;
  private noticeFit = 0;
  private readonly onNoticeLayout = () => {
    const height = parseFloat(document.documentElement.style.getPropertyValue('--notice-h')) || 0;
    // the can's foot already stands about 5% of the frame clear of the bottom edge
    this.noticeCover = height > 0 ? Math.max(0, (height + 14) / window.innerHeight - 0.05) : 0;
    this.lastActivityAt = performance.now();
  };
  /** 0..1 as the product page reaches its end: the pinned can lifts away clear of the footer. */
  private productExit = 0;
  /** Frames drawn since the narrow product stage scrolled out of view (a few, to settle, then the canvas holds). */
  private offstageFrames = 0;
  private heroLift = 0;
  /** Hero can scale factor so it fits between the header and the title (≤ 1). */
  private heroFit = 1;
  private govStart = 0;
  private govFrames = 0;
  private govStep = 0;
  public onQualityChange?: (level: QualityLevel) => void;
  private spinStart = -1e9;
  /** Reduced motion: no pointer tilt, no spin, no intro (set from the app). */
  public reducedMotion = false;
  private spinOffset = 0;
  private productCanIndex = 0;
  private routeBlend = 1;
  private hasRenderedHome = false;
  /** The constructor renders one frame in the default HOME mode: label streaming waits for the app's real route. */
  private routeSet = false;
  private lastPageFrameAt = 0;
  /** Last scroll, pointer, drag or spin input: at rest the scene only breathes, so it renders at 30 fps. */
  private lastActivityAt = 0;
  private idleThrottled = false;

  private readonly routeFrom = Array.from({ length: CAN_COUNT }, () => ({
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    scale: 0,
  }));
  private readonly routeCameraFrom = new THREE.Vector3(0, 0, 29);
  private readonly tmpVector = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpQuaternion = new THREE.Quaternion();
  public productViewerRotation = { x: 0, y: 0, targetX: 0, targetY: 0 };
  /** Scroll turns the product can from its front (0) to its facts panel (1), see setProductTurn. */
  private productTurn = { value: 0, target: 0 };
  /** Spin left on the product can after a fling (radians per second), decaying like a real can on a turntable. */
  private productSpin = 0;
  /**
   * Flavor change in place: the can makes one full turn and wears its new label from the fastest point of it, which
   * hides the change. `t` runs 0..1 (1 is still); `next` is the flavor it changes to, -1 once it has.
   */
  private readonly flavorTurn = { t: 1, next: -1 };
  /** Product page pack picker: how many cans the chosen pack holds, shown by the pack display (built on first use). */
  private productPackCount = 1;
  /** The pack count the stage builds: follows productPackCount only while the stage is on screen (see renderProduct). */
  private stagePackCount = 1;
  private pack: PackDisplay | null = null;
  /** Mix your pack: the chosen size, each slot's flavor index (-1 empty) and the DOM box the pack stands in. */
  private mixSize = 6;
  private readonly mixSlots = new Int8Array(24).fill(-1);
  private mixStage: HTMLElement | null = null;
  private readonly mixLoaded = new Uint8Array(FLAVORS.length);
  /** Hero: the camera eases back while the ring travels between flavors and settles when it stops. */
  private ringDolly = 0;
  /** Visitor turning the featured can (keys / drag), eased; glides back to the authored pose when idle. */
  private userTurn = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0, lastInput: -1e9 };
  private dragTurn = false;

  // Flavor colour wave: the new accent floods outward from the focused can.
  private accentFrom = new THREE.Color();
  private accentTo = new THREE.Color();
  private wipeStart = -1e9;
  private lastAccentIndex = -1;

  /** Cinema bars (DOM, found lazily) and their eased amount. */
  /** The single-can section the scroll last settled on (for the arrival light sweep). */
  private settledSection = -1;

  // Intro: cans rise into the ring after the loader.
  private introArmedAt = -1;
  private introStart = -1e9;
  public onRoar: (() => void) | null = null;

  /** One pose per SCENE_SEQUENCE waypoint (numeric fields only), and their field names: the scroll timeline. */
  private timelineStates: Record<string, number>[] = [];
  private timelineKeys: string[] = [];
  private timelineSeekedAt = -1;
  private targetTimelineProgress = 0;
  /** How far the Zamzam chapter's quiet light has come in (0–1, set by moments/zamzamLight.ts each frame). */
  public zamzamLight = 0;
  /** Bottom of the site header (CSS px), measured with the hero title: the desktop can's lid stays below it. */
  private headerBottomPx = 0;
  /** Touch screens, where Lenis drives the finger scroll (useSmoothScroll). */
  private readonly touchScroll = window.matchMedia('(pointer: coarse)').matches;
  private currentTimelineProgress = 0;
  /** Section position 0..9 (continuous), for the stage's slow drift. */
  public sectionPosition = 0;
  /** Smoothed scroll speed in sections per second (signed): drives can inertia and the ice dust. */
  public scrollVelocity = 0;
  private lastSectionPosition = 0;

  /** When set, shaders and animation phases use this clock instead of real time (deterministic captures). */
  public timeOverride: number | null = null;
  public readonly focusScreen = new THREE.Vector2(0.5, 0.45);

  /**
   * The canvas size in CSS px. On phones the height is the large viewport (the tallest seen at this width, i.e.
   * with the address bar hidden): the bar collapsing and expanding while scrolling fired a resize every time, and
   * each one reallocated the canvas mid-scroll and shifted the framing. Now the bar
   * simply slides over the bottom of the canvas. A width change (rotation) measures afresh.
   */
  public viewWidth = 0;
  public viewHeight = 0;
  private measureView() {
    const width = window.innerWidth;
    const height = this.isLowPower && width === this.viewWidth ? Math.max(this.viewHeight, window.innerHeight) : window.innerHeight;
    const changed = width !== this.viewWidth || height !== this.viewHeight;
    this.viewWidth = width;
    this.viewHeight = height;
    return changed;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.isLowPower = window.innerWidth < 1024 || /iPad|iPhone|iPod|Android/.test(navigator.userAgent);
    this.cheapCan = this.isLowPower && !wantsRichCan(readDeviceSignals(false));
    this.measureView();
    const width = this.viewWidth;
    const height = this.viewHeight;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true, // the picture is drawn straight to the canvas, so this is the only edge smoothing (phones too)
      alpha: false,
      powerPreference: 'high-performance',
    });
    // reading a shader's error log makes the browser wait for that shader: development only
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.setPixelRatio(this.idealPixelRatio('HIGH'));
    this.renderer.setSize(width, height);
    this.renderer.setClearColor(SCENE_COLOR.night, 1);
    applyTone(this.renderer, 1.08);
    enableStudioTurn();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(20, width / height, 0.1, 1000);
    this.camera.position.set(0, 0, 29);

    this.environments = createStudioEnvironments(this.renderer);
    this.scene.environment = this.environments.studio.texture;
    if (this.isLowPower) setHandheldDetail();
    this.setupLights();
    this.setupSceneObjects();

    this.quality = this.isLowPower ? 'MEDIUM' : 'HIGH';
    this.stage = new Stage();
    this.scene.add(this.stage.background, this.stage.foreground);

    this.buildMasterTimeline();
    this.roarMoment = new RoarMoment(this);
    this.crack = new CanCrack();
    this.moments.push(this.roarMoment, this.crack, new GhostText(this), new FlavorLetters(this), new ZamzamLight());
    if (!this.isLowPower) this.reflections = new FloorReflections(this.scene, this.cans, this.labels);
    this.bindEvents();
    (window as unknown as { __GRIZZLY_SCENE__: SceneManager }).__GRIZZLY_SCENE__ = this;
    this.warm = this.warmUp();
  }

  /** Resolves once every shader is compiled and the first frame is drawn (the loader waits for it, up to its own cap). */
  public warm: Promise<void>;
  /** Resolves once the current route's cans wear at least their small labels. */
  public labelled: Promise<unknown> = Promise.resolve();
  private disposed = false;

  /**
   * Nothing is drawn until every material in the scene is compiled, on the GPU's own threads where it can. Drawing any
   * earlier makes the browser wait for the shaders on the main thread: that was an eight-second freeze on a first
   * visit. Then one rehearsal frame shows everything the page will ever show, so no effect meets the GPU for the first
   * time in the middle of a scroll. The loader covers both.
   */
  private async warmUp() {
    await this.compile();
    if (this.disposed) return;
    this.rehearse();
    if (this.isLowPower) this.fitPixelRatio();
    this.lastTime = performance.now();
    this.govReadyAt = this.lastTime + 4000;
    this.animate(this.lastTime);
    this.preparePacks(this.routeMode === 'MIX' ? 0 : this.routeMode === 'PRODUCT' ? 1200 : 4500);
  }

  /** True once the packs are built and their materials compiled: until then nothing draws them (see preparePacks). */
  private packsReady = false;
  private packsStarted = false;

  /**
   * The packs (product page, mix) are built and compiled in a quiet moment, before anyone needs them. Drawn cold, their
   * materials stopped the page for 1.4 s while the browser waited for the graphics chip.
   */
  private preparePacks(wait: number) {
    window.setTimeout(() => {
      if (this.disposed || this.packsStarted) return;
      const quiet = this.isLowPower && this.routeMode === 'HOME' ? 5000 : 700;
      if (wait > 0 && performance.now() - this.lastActivityAt < quiet) {
        this.preparePacks(700); // someone is scrolling: try again when it is quiet
        return;
      }
      this.packsStarted = true;
      const pack = this.ensurePack();
      FLAVORS.forEach((_, index) => pack.setFlavorLabel(index, this.labels.get(index)));
      pack.prepare();
      void this.compile().then(() => {
        this.packsReady = true;
        this.lastActivityAt = performance.now();
      });
    }, wait);
  }

  /** Compiles whatever is new in the scene, off the render path. Gives up waiting (never rejects) after ten seconds. */
  private compile() {
    return Promise.race([
      this.renderer.compileAsync(this.scene, this.camera).then(
        () => undefined,
        () => undefined
      ),
      new Promise<void>((resolve) => window.setTimeout(resolve, 10_000)),
    ]);
  }

  /** Resolves once the entrance has played, or at the first touch: loads that can wait never share its frames. */
  private afterIntro() {
    return new Promise<void>((resolve) => {
      const check = () => {
        if (this.disposed || this.isPointerDown || this.introStart < performance.now() - 2000) resolve();
        else window.setTimeout(check, 200);
      };
      check();
    });
  }

  /**
   * Resolves in the next still moment: no finger down, no scroll, no ring travel, the entrance over. Six seconds at most,
   * but never during the entrance. Under the loader nothing can be seen to stutter, so it resolves at once.
   */
  private whenStill() {
    const start = performance.now();
    return new Promise<void>((resolve) => {
      const check = () => {
        const now = performance.now();
        const introOver = this.introStart < now - 2000;
        const still = !this.isPointerDown && now - this.lastActivityAt > 260;
        const covered = this.introStart === Number.POSITIVE_INFINITY;
        if (this.disposed || covered || (introOver && (still || now - start > 6000))) resolve();
        else window.setTimeout(check, 120);
      };
      check();
    });
  }

  /**
   * Phones: how sharp this graphics chip can draw and still keep 60 frames a second, found once under the loader by
   * timing one close-up can. A fast phone keeps the full 2x; a slow one starts at the density it can hold, instead of
   * stuttering until the governor notices.
   */
  private fitPixelRatio() {
    const can = this.cans[0];
    const gl = this.renderer.getContext();
    const pixel = new Uint8Array(4);
    const { x, y, z } = this.camera.position;
    this.camera.position.set(0, 0, 14);
    can.visible = true;
    let best = Infinity;
    for (let i = 0; i < 3; i += 1) {
      const start = performance.now();
      this.renderer.render(this.scene, this.camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits until the frame is really drawn
      if (i > 0) best = Math.min(best, performance.now() - start);
    }
    can.visible = false;
    this.camera.position.set(x, y, z);
    const ratio = this.renderer.getPixelRatio();
    const fit = ratio * Math.sqrt(PHONE_FRAME_MS / Math.max(best, 1));
    this.setPixelRatio(Math.min(ratio, Math.max(PHONE_MIN_RATIO, Math.round(fit * 20) / 20)));
  }

  private rehearse() {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((object) => {
      if (object.visible) return;
      hidden.push(object);
      object.visible = true;
    });
    this.renderer.render(this.scene, this.camera);
    hidden.forEach((object) => (object.visible = false));
  }

  // ───────────────────────── setup ─────────────────────────

  /**
   * One cold overhead key follows the focused can so its top rim catches a hot specular; a
   * flavor-tinted back light separates the silhouette. Everything else stays dark.
   */
  private setupLights() {
    this.hemiLight = new THREE.HemisphereLight(SCENE_COLOR.skyFill, SCENE_COLOR.groundFill, 0.14);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(SCENE_COLOR.key, 0.6);
    this.keyLight.position.set(-1.6, 6.5, 4.2);
    this.scene.add(this.keyLight, this.keyLight.target);

    // a strong back light draws a bright chrome edge round every silhouette (product-film look)
    this.rimLight = new THREE.DirectionalLight(SCENE_COLOR.rim, 2.6);
    this.rimLight.position.set(3.2, 3.5, -5);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.DirectionalLight(SCENE_COLOR.softFill, 0.18);
    this.fillLight.position.set(2.6, -0.6, 4.0);
    // phones: every light is worked out again for every pixel, so this faint one joins the sky light (updateStage)
    if (!this.isLowPower) this.scene.add(this.fillLight);

    this.baseFill = new THREE.DirectionalLight(SCENE_COLOR.baseFill, 0.9);
    this.baseFill.position.set(0.5, -6, 3);
    this.scene.add(this.baseFill);

    this.flashLight = new THREE.DirectionalLight(SCENE_COLOR.white, 0);
    this.flashLight.position.set(0, 7, 2);
    this.scene.add(this.flashLight, this.flashLight.target);
  }

  private setupSceneObjects() {
    this.labels = new LabelTextures(this.renderer);
    // (phones: level 2 is the full-quality 2k, for close-ups only; see LabelTextures.phoneLevels)
    this.labels.maxLod = this.dataSaver ? 1 : 2;
    this.labels.loadNormals = !this.cheapCan;
    this.labels.phoneLevels = this.isLowPower;
    if (this.isLowPower) this.labels.whenStill = () => this.whenStill();
    this.labels.onChange = (flavorIndex) => this.applyLabelMaps(flavorIndex);

    for (let i = 0; i < CAN_COUNT; i += 1) {
      const maps = this.labels.get(i % FLAVORS.length);
      const can = createCanMesh(maps.albedo, maps.surface, this.cheapCan, this.cheapCan ? null : maps.normal, this.environments.metal.texture);
      setCanAccent(can, FLAVORS[i % FLAVORS.length].theme.secondary);
      setCanFinish(can, FLAVORS[i % FLAVORS.length].id);
      can.visible = false;
      this.cans.push(can);
      this.scene.add(can);
    }
    // No label is downloaded here: a plain page never shows a can, and a product page only needs its own flavor.
    // The home story loads the 1k level of every flavor (≈120 KB each) from setRoute('HOME'); sharper levels
    // stream in by need (streamLabels).

    this.canHoverInfluence = new Float32Array(CAN_COUNT);
    this.canIdlePhase = new Float32Array(CAN_COUNT);
    for (let i = 0; i < CAN_COUNT; i += 1) this.canIdlePhase[i] = Math.random() * Math.PI * 2;
  }

  /** Re-points every can (and its reflection) at a flavor's current textures. */
  private applyLabelMaps(flavorIndex: number) {
    const maps = this.labels.get(flavorIndex);
    this.cans.forEach((can, i) => {
      if (i % FLAVORS.length !== flavorIndex) return;
      const shell = can.getObjectByName('Shell') as THREE.Mesh | undefined;
      const material = shell?.material as THREE.MeshStandardMaterial | undefined;
      if (!material) return;
      material.map = maps.albedo;
      material.metalnessMap = maps.surface;
      material.roughnessMap = maps.surface;
      if (!this.cheapCan) material.normalMap = maps.normal;
    });
    this.reflections?.setAlbedo(flavorIndex, maps.albedo);
    // to the GPU now, not in the frame that first shows the can
    [maps.albedo, maps.surface, maps.normal].forEach((texture) => this.renderer.initTexture(texture));
  }

  /**
   * Streams label detail by need, not by default (it used to pull 2k for all six flavors and a 4k for the
   * hero, ≈14 MB before the first scroll):
   *   1k  every can, first frame (≈120 KB each)
   *   2k  the focused can (phones: only in close-ups); neighbours get their surface maps (they carry the
   *       brushed-metal look)
   *   4k  only a close-up on a capable, high-density screen, never on phones or with data saver on
   * The next flavor's 2k is prefetched when idle, but only on capable, unmetered-looking devices.
   */
  private lastStreamKey = '';
  private firstSharpLabel = true;
  private streamLabels(focusFlavor: number, closeUp: boolean) {
    const key = `${focusFlavor}:${closeUp}`;
    if (key === this.lastStreamKey) return;
    this.lastStreamKey = key;
    const count = FLAVORS.length;
    void this.labels.ensureSurface(focusFlavor);
    // Every device gets the focused can's 2k label (phones the light ETC1S one: their 1k level looked soft on a 2-3x
    // screen). The very first sharp label (≈1.3 MB, 340 KB on phones) waits for an idle moment after the first frames, so it never competes with
    // the 1k labels, the transcoder and the page itself on a first visit; later flavors load at once.
    const sharpen = () => void this.labels.ensureAlbedo(focusFlavor, 1);
    if (this.firstSharpLabel) {
      this.firstSharpLabel = false;
      const whenIdle = () => {
        const idleWindow = window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number };
        if (idleWindow.requestIdleCallback) idleWindow.requestIdleCallback(sharpen, { timeout: 2500 });
        else window.setTimeout(sharpen, 1200);
      };
      if (this.isLowPower) void this.afterIntro().then(whenIdle);
      else whenIdle();
    } else {
      sharpen();
    }
    [1, count - 1].forEach((step) => void this.labels.ensureSurface((focusFlavor + step) % count));
    if (closeUp && this.wantsDetail4k()) void this.labels.ensureAlbedo(focusFlavor, 2);
    // Phones: the benefit close-ups blow the label up past what the light ETC1S 2k holds (its text turned soft and
    // blocky), so a close-up takes the full-quality 2k.
    if (closeUp && this.isLowPower && !this.dataSaver) void this.labels.ensureAlbedo(focusFlavor, 2);
    // ...and fetches it ahead, soon after the light one is on, so the label is decoded before
    // the first swipe reaches the close-ups (loaded on arrival, its download and transcode landed mid-glide: the can
    // stalled and the scroll hitched)
    if (!closeUp && this.isLowPower && !this.dataSaver) {
      // (never on the first touch: that put a 1.2 MB label on the phone's hands just as the can began to move)
      void this.afterIntro().then(() => this.labels.ensureAlbedo(focusFlavor, 1)).then(() => {
        const ahead = () => void this.labels.ensureAlbedo(this.carousel.getIndex(), 2);
        const idleWindow = window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number };
        if (idleWindow.requestIdleCallback) idleWindow.requestIdleCallback(ahead, { timeout: 3000 });
        else window.setTimeout(ahead, 1200);
      });
    }
    if (this.isLowPower || this.dataSaver) return;
    // Prefetch the next flavor's 2k only once the visitor has engaged (a bounce never pays for it), and only
    // when the browser is idle.
    void this.engaged.then(() => {
      const idle = () => void this.labels.ensureAlbedo((this.carousel.getIndex() + 1) % count, 1);
      const idleWindow = window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number };
      if (idleWindow.requestIdleCallback) idleWindow.requestIdleCallback(idle, { timeout: 4000 });
      else window.setTimeout(idle, 1500);
    });
  }

  /** Resolves on the visitor's first pointer, key, touch, wheel or scroll input. */
  private removeEngagedListeners: () => void = () => {};
  private readonly engaged: Promise<void> = new Promise((resolve) => {
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
    const remove = () => events.forEach((name) => window.removeEventListener(name, done));
    const done = () => {
      remove();
      resolve();
    };
    this.removeEngagedListeners = remove;
    events.forEach((name) => window.addEventListener(name, done, { passive: true }));
  });

  /** Data saver or a 2g connection: stay on the small levels. */
  private readonly dataSaver = (() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return Boolean(connection && (connection.saveData || /(^|-)2g$/.test(connection.effectiveType ?? '')));
  })();

  /** 4k only pays off where the label is shown at 1.5+ texels per pixel: capable GPUs on dense screens. */
  private wantsDetail4k() {
    // (1.25+: common laptop scaling already shows the 2k label soft in a close-up)
    return !this.isLowPower && !this.dataSaver && this.quality === 'HIGH' && this.labels.maxLod >= 2 && window.devicePixelRatio >= 1.25;
  }

  // ───────────────────────── intro ─────────────────────────

  /**
   * The return from the end of the page to the hero, all of it tied to the scroll so nothing jumps: the row of cans lifts
   * out of the top of the frame, the studio stands empty for a moment (LOOP_CUT, where the camera changes place unseen),
   * then the hero ring rises from below, the centre can first, and comes to rest exactly where the top of the page
   * begins. The wrap happens on that identical frame. 0 at the newsletter, 1 at the wrap.
   */
  private get loopProgress() {
    return THREE.MathUtils.clamp(this.currentTimelineProgress * (SCENE_SEQUENCE.length - 1) - (SCENE_SEQUENCE.length - 2), 0, 1);
  }

  /** Holds the hero cans below frame until playIntro() (called when the loader leaves). */
  public armIntro() {
    if (this.reducedMotion) return;
    this.introArmedAt = performance.now();
    this.introStart = Number.POSITIVE_INFINITY;
  }

  public playIntro() {
    if (this.introArmedAt < 0) return;
    this.introArmedAt = -1;
    this.introStart = performance.now();
  }

  /** The roar (first scroll of a visit): a growl, for visitors with sound on. */
  public roar() {
    // only while the hero is in view
    if (this.sectionPosition > 1) return;
    this.roarMoment.trigger();
  }

  /** Index (into `cans`) of the can at the centre of the hero ring. */
  public featuredCanIndex() {
    const count = this.cans.length;
    return ((Math.round(this.carousel.position / this.carousel.spacing) % count) + count) % count;
  }

  /** The box the centre hero can fills on screen as last posed (CSS px), measured from its own shape. */
  public heroCanBox() {
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const point = new THREE.Vector3();
    this.camera.updateMatrixWorld();
    const can = this.cans[this.featuredCanIndex()];
    can.updateMatrixWorld(true);
    can.traverse((object) => {
      const position = (object as THREE.Mesh).geometry?.getAttribute('position');
      if (!position) return;
      for (let i = 0; i < position.count; i += 1) {
        point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld).project(this.camera);
        const x = (point.x * 0.5 + 0.5) * this.viewWidth;
        const y = (0.5 - point.y * 0.5) * this.viewHeight;
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x);
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y);
      }
    });
    return box;
  }

  /** Cracks the centre hero can open (click on it, or the O key). Only while the hero ring is on screen. */
  public crackOpen() {
    if (this.routeMode !== 'HOME' || this.data.wave < 0.6) return;
    this.crack.trigger(this.featuredCanIndex());
  }

  /** The centre hero can's index when the point hits it, else -1. */
  private centreCanAt(clientX: number, clientY: number) {
    const hit = this.pickCan(clientX, clientY, this.cans);
    if (!hit) return -1;
    const index = this.cans.indexOf(hit);
    return index === this.featuredCanIndex() ? index : -1;
  }

  /** 0 = held below frame, 1 = settled; staggered outward from the centre can. */
  private introProgress(time: number, stepDist: number) {
    if (this.introStart < 0) return 1;
    const local = Math.min(1, Math.max(0, (time - this.introStart - stepDist * 130) / 1250));
    const c = 1.15; // easeOutBack: a small settle past the mark
    return 1 + (c + 1) * (local - 1) ** 3 + c * (local - 1) ** 2;
  }

  /**
   * Keeps the focused hero can clear of the HTML title: given the title's top edge in CSS px,
   * lift the ring until the can's lowest point sits a margin above it.
   */
  public setHeroSafeBottom(titleTopPx: number, headerBottomPx = 0) {
    this.headerBottomPx = headerBottomPx;
    const height = this.viewHeight;
    const isMobile = window.innerWidth < 768;
    const distance = (isMobile ? this.data.camPosZ + 6.5 : this.data.camPosZ) - CAROUSEL_CONFIG.heroLift;
    const unitsPerPx = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * distance) / height;
    // a clear gap between the can's base and the title (14 px let the base sit on the letters once the can
    // leaned or lifted toward the pointer)
    const marginPx = 40;
    const safeY = (height / 2 - (titleTopPx - marginPx)) * unitsPerPx;
    const baseScale = isMobile ? CAROUSEL_CONFIG.heroScaleMobile : CAROUSEL_CONFIG.heroScale;
    // and a clear gap under the header: the lid never meets the logo, even leaning or lifted toward the pointer
    const topY = (height / 2 - (headerBottomPx + marginPx * 0.8)) * unitsPerPx;
    const available = headerBottomPx > 0 ? topY - safeY : Number.POSITIVE_INFINITY;
    // phones keep the roomier span: their can stands closer to upright under a smaller header
    const span = isMobile ? 5.0 : HERO_CAN_SPAN;
    // short laptop windows (1280×720) need the can well under 0.6×, or its lid rides into the header logo
    this.heroFit = Math.min(1, Math.max(0.4, available / (span * baseScale)));
    const scale = baseScale * this.heroFit;
    // the base sits about 2.15 scaled units below the can's centre once tilted (2.6 lifted the can ~60 px too high,
    // into the header logo)
    const canBottom = CAROUSEL_CONFIG.yBase + (isMobile ? 0.7 : 0) - (isMobile ? 2.6 : HERO_BASE_DROP) * scale;
    // The hero camera looks slightly up and sits a little low: both move the can down the screen.
    const heroCamera = SCENE_STATES.hero.camera;
    this.heroLift = safeY - canBottom + distance * Math.tan(heroCamera.rotX) + heroCamera.posY;
    if (!isMobile && available !== Number.POSITIVE_INFINITY && available > span * scale) {
      this.heroLift += (available - span * scale) * 0.3;
    }
  }

  // ───────────────────────── quality ─────────────────────────

  /**
   * Steps quality down when the device can't hold ~40 fps for two windows in a row (a single hitch, a shader compile
   * or a hidden tab never counts). It sheds effects before sharpness: extra density first, then the
   * lens passes, then the low tier, and it never renders below the screen's own CSS resolution (at 0.75× the cans'
   * edges and labels turned soft and jagged, which read as cheap cans).
   *
   * Each step is a trial: if the two windows after it are not at least 15% faster, the frame rate is capped by the
   * device, not by our load (a phone in battery-saver mode, or any 30 Hz display, runs at a steady 30 fps whatever we
   * draw). The step is then undone and the governor stops: stepping on would only blur the cans for nothing. That
   * undo is the one way quality comes back up within a visit.
   */
  private govSlowWindows = 0;
  private govReadyAt = Infinity;
  private govBaseRatio = 0;
  private govCapped = false;
  private govTrial: { before: number; best: number; windows: number; ratio: number; quality: QualityLevel } | null = null;
  private governQuality(rawDelta: number, time: number) {
    // (only a hidden tab or a multi-second gap resets the count: a device whose every frame takes 300 ms is exactly
    // the one that must step down)
    if (rawDelta <= 0 || rawDelta > 2 || document.hidden || this.idleThrottled) {
      this.govStart = time;
      this.govFrames = 0;
      return;
    }
    if (!this.govStart) this.govStart = time;
    this.govFrames += 1;
    const elapsed = time - this.govStart;
    // phones measure 1 s windows: with Lenis driving touch, a slow frame is a stuttering scroll, so step down sooner
    if (elapsed < (this.isLowPower ? 1000 : 2000)) return;
    const fps = (this.govFrames * 1000) / elapsed;
    this.govStart = time;
    this.govFrames = 0;
    if (time < this.govReadyAt || this.govCapped) return; // startup (shader compiles, texture uploads) never counts
    const trial = this.govTrial;
    if (trial) {
      trial.best = Math.max(trial.best, fps);
      trial.windows += 1;
      if (trial.windows < 2) return;
      this.govTrial = null;
      if (trial.best < trial.before * 1.15) {
        this.govStep -= 1;
        this.setPixelRatio(trial.ratio);
        this.applyQuality(trial.quality);
        this.govCapped = true;
      }
      return;
    }
    if (this.govStep >= 3) return;
    // while the picture is drawn denser than the screen there is sharpness to spare: give it up before the scroll suffers
    const floor = this.renderer.getPixelRatio() > Math.max(1, window.devicePixelRatio) + 0.01 ? 52 : 40;
    this.govSlowWindows = fps >= floor ? 0 : this.govSlowWindows + 1;
    // phones step down after one slow window (two let a struggling phone stutter through the first scrolls)
    if (this.govSlowWindows < (this.isLowPower ? 1 : 2)) return;
    // a new size means a new canvas: never in the middle of a swipe, only once the page is at rest
    if (this.isLowPower && (this.isPointerDown || Math.abs(this.scrollVelocity) > 0.05)) return;
    this.govSlowWindows = 0;
    this.govTrial = { before: fps, best: 0, windows: 0, ratio: this.renderer.getPixelRatio(), quality: this.quality };
    this.govStep += 1;
    // from the density actually in use (the tier's cap), not the screen's: on a tablet capped at 1.5x the first
    // "step down" to 0.8 of the screen's 2x was a step up
    const base = (this.govBaseRatio ||= this.renderer.getPixelRatio());
    const ratios = this.isLowPower ? [base, Math.max(1.25, base * 0.85), 1.25, 1.25] : [base, Math.max(1, base * 0.8), 1, 1];
    this.setPixelRatio(ratios[this.govStep]);
    if (this.govStep === 2) this.applyQuality('MEDIUM');
    if (this.govStep >= 3) this.applyQuality('LOW');
  }

  private setPixelRatio(ratio: number) {
    if (Math.abs(ratio - this.renderer.getPixelRatio()) > 0.001) this.renderer.setPixelRatio(ratio);
  }

  /**
   * How many pixels to draw per CSS pixel. Phones and dense screens: their own density, up to 2x. A capable desktop on a
   * plain 1x monitor draws 1.5x and lets the browser scale down, which is what keeps small label print and thin rims
   * clean there. A pixel budget holds very large windows back.
   */
  private idealPixelRatio(level: QualityLevel) {
    const density = window.devicePixelRatio || 1;
    if (level === 'LOW') return Math.min(density, 1);
    if (this.isLowPower) return Math.min(density, window.innerWidth < 768 ? 2 : 1.5);
    if (level === 'MEDIUM') return Math.min(density, 1.5);
    const budget = Math.sqrt(5_200_000 / Math.max(1, this.viewWidth * this.viewHeight));
    return Math.max(Math.min(density, 1), Math.min(2, Math.max(density, 1.5), budget));
  }

  private applyQuality(level: QualityLevel) {
    if (this.quality === level) return;
    this.quality = level;
    this.reflections?.setEnabled(level !== 'LOW');
    this.onQualityChange?.(level);
  }

  /** Smart quality (HIGH / MEDIUM / LOW / STATIC) from the app's device probe. */
  public setQuality(level: QualityLevel | 'STATIC') {
    if (level === 'STATIC') {
      this.isRunning = false;
      return;
    }
    this.isRunning = true;
    // The cheap tier also streams only the small textures and skips emboss maps (a weak device must never look broken
    // or stall on downloads it cannot use).
    if (level === 'LOW') {
      this.labels.maxLod = Math.min(this.labels.maxLod, 1);
      this.labels.loadNormals = false;
    }
    this.setPixelRatio(this.idealPixelRatio(level));
    this.applyQuality(level);
  }

  // ───────────────────────── controls ─────────────────────────

  /** Phone tilt (-1..1) drives the same parallax as the desktop pointer. */
  public setDeviceTilt(x: number, y: number) {
    this.pointer.x = x * 640;
    this.pointer.y = y * 640;
  }

  private tilt() {
    return this.reducedMotion ? 0 : this.data.pointerInfluence * 2;
  }

  /** Lights one benefit block on the featured can's label (-1 turns the glow off). */
  public setBenefitGlow(index: number) {
    this.benefitGlowIndex = index;
  }

  /** The lit label region the shader draws: it glides to the active block instead of snapping between blocks. */
  private readonly glowRect = new THREE.Vector4();
  private glowRectReady = false;
  private stepGlowRect(delta: number) {
    if (this.benefitGlowIndex < 0) {
      this.glowRectReady = false; // the next benefit lights up in place; the last position is kept while the glow fades
      return;
    }
    const target = BENEFIT_GLOW_RECTS[this.benefitGlowIndex];
    if (!this.glowRectReady || this.reducedMotion) {
      this.glowRect.copy(target);
      this.glowRectReady = true;
    } else {
      this.glowRect.lerp(target, damp(MOTION_RATE.transition, delta));
    }
  }

  /** Pushes scroll-driven label darkening and the benefit glow into a can's shader. */
  private applyLabelState(can: THREE.Group, isFeatured: boolean) {
    const surface = getCanSurface(can);
    if (!surface) return;
    surface.uLabelDim.value = isFeatured ? this.data.labelDim : 0;
    const strength = isFeatured ? this.benefitGlowStrength * this.data.labelDim : 0;
    surface.uGlowStrength.value = strength;
    if (strength > 0.001) {
      // in the Zamzam chapter the lit block takes gold, not the flavor colour
      surface.uGlowColor.value.copy(this.glowColor).lerp(ZAMZAM_GOLD, this.zamzamLight);
      surface.uGlowRect.value.copy(this.glowRect);
    }
  }

  /**
   * Master timeline built from SCENE_SEQUENCE: segment k spans [k, k + 1]; the transition to
   * state k + 1 runs through the middle of the segment so each section holds its pose while it
   * is centred in the viewport. (A built-in seek replaced GSAP, which only ever drove this timeline:
   * the same windows and power2.inOut ease, ~35 KB gzipped lighter.)
   */
  private timelinePhone = false;
  private buildMasterTimeline() {
    const stateToData = (state: SceneStateConfig) => ({
      camPosX: state.camera.posX,
      camPosY: state.camera.posY,
      camPosZ: state.camera.posZ,
      fov: state.camera.fov,
      camRotX: state.camera.rotX,
      camRotY: state.camera.rotY,
      camRotZ: state.camera.rotZ,
      canScale: state.product.scale,
      canPosX: state.product.posX,
      canPosY: state.product.posY,
      canPosZ: state.product.posZ,
      canRotX: state.product.rotX,
      canRotY: state.product.rotY,
      canRotZ: state.product.rotZ,
      canSpin: state.product.spin,
      spacing: state.spacing,
      wave: state.wave,
      swirl: state.swirl,
      pointerInfluence: state.lighting.pointerInfluence,
      labelDim: state.lighting.labelDim ?? 0,
      ...state.stage,
    });

    // under 1024 px the flavor copy sits centred at the bottom (phones and tablets), so the can takes the upright pose
    this.timelinePhone = window.innerWidth < 1024;
    this.timelineStates = SCENE_SEQUENCE.map(
      ({ state }) => {
        const base = SCENE_STATES[state];
        if (!this.timelinePhone) return stateToData(base) as Record<string, number>;
        const chapter = ['benefit01', 'benefit02', 'benefit03', 'benefit04'].indexOf(state);
        return stateToData(state === 'profile' ? { ...base, ...PROFILE_PHONE } : chapter >= 0 ? benefitPhone(base, chapter) : base) as Record<string, number>;
      }
    );
    this.timelineKeys = Object.keys(this.timelineStates[0]);
    this.timelineData = { ...this.data, ...stateToData(SCENE_STATES[SCENE_SEQUENCE[0].state]) };
    Object.assign(this.data, this.timelineData);
    this.seekTimeline(0);
  }

  /**
   * Writes the timeline pose at `progress` (0..1) into `timelineData`. Waypoint k holds from k - 0.15 to k + 0.15
   * (in section units); between waypoints k - 1 and k the pose blends over [k - 0.85, k - 0.15] with power2.inOut.
   * Phones have no hold: the can answers the finger from the first pixel and uses the whole swipe, so it moves slower.
   */
  private seekTimeline(progress: number) {
    if (progress === this.timelineSeekedAt) return;
    this.timelineSeekedAt = progress;
    const states = this.timelineStates;
    const last = states.length - 1;
    const t = progress * last;
    const hold = this.timelinePhone ? 0 : 0.15;
    const k = Math.min(last, Math.max(1, Math.floor(t + 1 - hold)));
    const local = Math.min(1, Math.max(0, (t - (k - 1 + hold)) / (1 - 2 * hold)));
    const eased = local < 0.5 ? 2 * local * local : 1 - (-2 * local + 2) ** 2 / 2;
    const from = states[k - 1];
    const to = states[k];
    const out = this.timelineData as unknown as Record<string, number>;
    if (k === last) {
      const loop = Math.min(1, Math.max(0, t - (last - 1)));
      const soft = smooth(loop);
      for (const key of this.timelineKeys) {
        out[key] = LOOP_BLENDED.has(key) ? from[key] + (to[key] - from[key]) * soft : (loop < LOOP_CUT ? from : to)[key];
      }
      return;
    }
    for (const key of this.timelineKeys) out[key] = from[key] + (to[key] - from[key]) * eased;
  }

  public seekProgress(progress: number) {
    if (!this.timelineStates.length) return;
    if (progress !== this.targetTimelineProgress) this.lastActivityAt = performance.now();
    this.targetTimelineProgress = Math.max(0, Math.min(1, progress));
    this.sectionPosition = this.targetTimelineProgress * (SCENE_SEQUENCE.length - 1);
    // The ring is only interactive while the hero section is centred.
    const segment = 1 / (SCENE_SEQUENCE.length - 1);
    this.currentMode = progress < segment * 0.5 ? 'hero-carousel' : 'feature-editorial';
  }

  // ───────────────────────── pointer ─────────────────────────

  private onPointerDown = (e: PointerEvent) => {
    if (this.routeMode !== 'HOME') return;
    // single-can scenes: dragging turns the can; hero and lineup keep their own drag
    this.dragTurn = this.data.wave < 0.4 && this.data.swirl < 0.4;
    // a finger scrolls the story: it must first prove it moves sideways, and only the hero ring answers it then
    this.touchUndecided = e.pointerType === 'touch';
    this.isPointerDown = true;
    this.isDragging = false;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.lastDragTime = performance.now();
    this.dragVelocityX = 0;
    this.dragVelocityY = 0;
    // Hero: hold the centre can still for a moment to pick it up.
    this.pressedCan = this.data.wave > 0.6 ? this.centreCanAt(e.clientX, e.clientY) : -1;
    window.clearTimeout(this.pickTimer);
    if (this.pressedCan >= 0 && !this.reducedMotion) {
      this.pickTimer = window.setTimeout(() => {
        if (!this.isPointerDown || this.isDragging) return;
        this.picked = true;
        this.userTurn.lastInput = performance.now();
        audioManager.playCanHover(494, 0.3);
      }, 280);
    }
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // not capturable (synthetic event): dragging still works without capture
    }
  };

  private touchUndecided = false;

  private onPointerMoveDrag = (e: PointerEvent) => {
    if (!this.isPointerDown) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    if (this.touchUndecided && !this.picked) {
      const axis = swipeAxis(dx, dy);
      if (!axis) return;
      if (axis === 'y' || this.dragTurn) {
        // the page's gesture: the can holds its pose, so a slanted swipe never turns the label or changes the flavor
        window.clearTimeout(this.pickTimer);
        this.isPointerDown = false;
        return;
      }
      this.touchUndecided = false;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
    if (!this.isDragging && Math.hypot(dx, dy) > 6) this.isDragging = true;
    const now = performance.now();
    const dt = Math.max(1, now - this.lastDragTime);
    this.lastDragTime = now;
    this.dragVelocityX += ((e.clientX - this.lastDragX) / dt - this.dragVelocityX) * 0.35;
    this.dragVelocityY += ((e.clientY - this.lastDragY) / dt - this.dragVelocityY) * 0.35;
    if (this.isDragging && (this.dragTurn || this.picked)) {
      // a held can turns on both axes (picked up in the hero), a featured can turns around its axis
      this.turnCan((e.clientX - this.lastDragX) * 0.012, this.picked ? (e.clientY - this.lastDragY) * 0.006 : 0);
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      return;
    }
    this.lastDragY = e.clientY;
    if (this.isDragging && this.data.wave > 0.4) {
      const stepX = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      const deltaWorld = stepX * (14 / Math.max(window.innerWidth, 320));
      this.carousel.position -= deltaWorld;
      this.carousel.target -= deltaWorld;
    }
  };

  private onPointerUpDrag = (e: PointerEvent) => {
    if (!this.isPointerDown) return;
    this.isPointerDown = false;
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // nothing captured
    }
    window.clearTimeout(this.pickTimer);
    const recent = performance.now() - this.lastDragTime < 90; // a fling only if the pointer was still moving
    if (this.isDragging && (this.dragTurn || this.picked)) {
      // fling: the can keeps spinning in the direction it was thrown and eases to a stop
      if (recent && !this.reducedMotion) this.turnCan(THREE.MathUtils.clamp(this.dragVelocityX * 0.5, -6, 6), 0);
      this.isDragging = false;
      this.picked = false;
      return;
    }
    if (this.picked) {
      // held without a drag: put it back
      this.picked = false;
      return;
    }
    if (this.isDragging) {
      this.isDragging = false;
      // momentum: a quick swipe carries the ring on by up to three cans, then it snaps to a can
      const fling = recent && !this.reducedMotion
        ? THREE.MathUtils.clamp(-this.dragVelocityX * (14 / Math.max(window.innerWidth, 320)) * 260, -3 * this.carousel.spacing, 3 * this.carousel.spacing)
        : 0;
      this.carousel.target = Math.round((this.carousel.position + fling) / this.carousel.spacing) * this.carousel.spacing;
    } else if (this.routeMode === 'HOME') {
      if (this.data.swirl > 0.4) this.handleLineupClick(e.clientX, e.clientY);
      else if (this.data.wave > 0.4) this.handleCanClick(e.clientX, e.clientY);
    }
  };

  private pickCan(clientX: number, clientY: number, pool: THREE.Group[]): THREE.Group | null {
    this.pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
    this.pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hit = this.raycaster.intersectObjects(pool, true)[0];
    let node: THREE.Object3D | null = hit?.object ?? null;
    while (node) {
      if (pool.includes(node as THREE.Group)) return node as THREE.Group;
      node = node.parent;
    }
    return null;
  }

  private handleLineupClick = (clientX: number, clientY: number) => {
    const clicked = this.pickCan(clientX, clientY, this.cans);
    if (!clicked) return;
    const canIndex = this.cans.indexOf(clicked) % FLAVORS.length;
    this.carousel.goTo(canIndex);
    audioManager.playCanHover([330, 370, 415, 494, 554, 659][canIndex % 6], 0.28);
  };

  private handleCanClick = (clientX: number, clientY: number) => {
    const clicked = this.pickCan(clientX, clientY, this.cans);
    if (!clicked) return;
    const canIndex = this.cans.indexOf(clicked);
    const target = canIndex * this.carousel.spacing - this.carousel.position;
    const minX = this.cans.length * -0.5 * this.carousel.spacing;
    const maxX = this.cans.length * 0.5 * this.carousel.spacing;
    const x = wrap(target, minX, maxX);
    if (Math.abs(x) < 0.65 * this.carousel.spacing) {
      this.crack.trigger(canIndex);
      this.onHeroCanClicked?.();
    }
    else this.carousel.target += Math.round(x / this.carousel.spacing) * this.carousel.spacing;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.routeMode !== 'HOME' || this.data.wave < 0.6) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 12) {
      e.preventDefault();
      this.carousel.target += Math.sign(e.deltaX) * this.carousel.spacing;
    }
  };

  /** Called when the GPU has taken the 3D away and not given it back: the app shows its still pictures instead. */
  public onContextGone: (() => void) | null = null;
  private contextTimer = -1;

  private onContextLost = (e: Event) => {
    e.preventDefault(); // asks the browser to hand the context back
    this.contextLost = true;
    window.clearTimeout(this.contextTimer);
    this.contextTimer = window.setTimeout(() => this.contextLost && this.onContextGone?.(), 5000);
  };

  /** three uploads geometry, textures and shaders again by itself; the two studios were drawn on the GPU, so redraw them. */
  private onContextRestored = () => {
    window.clearTimeout(this.contextTimer);
    const before = this.environments;
    this.environments = createStudioEnvironments(this.renderer);
    this.scene.environment = this.environments.studio.texture;
    this.scene.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (material && !Array.isArray(material) && material.envMap === before.metal.texture) material.envMap = this.environments.metal.texture;
    });
    before.studio.dispose();
    before.metal.dispose();
    this.contextLost = false;
    this.lastTime = performance.now();
  };

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener(NOTICE_LAYOUT_EVENT, this.onNoticeLayout);
    this.onNoticeLayout();
    window.addEventListener('mousemove', this.onMouseMove, { passive: true });
    window.addEventListener('wheel', this.onWheel, { passive: false });
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMoveDrag);
    this.canvas.addEventListener('pointerup', this.onPointerUpDrag);
    this.canvas.addEventListener('pointercancel', this.onPointerUpDrag);
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  // ───────────────────────── routes ─────────────────────────

  /**
   * Route switch. Entering a product carries the featured can over: every can's current transform
   * is captured and the loop blends from it to the product pose (the others shrink away).
   */
  public setRoute(mode: 'HOME' | 'PRODUCT' | 'PAGE' | 'MIX', productSlug?: string) {
    const previous = this.routeMode;
    // from one flavor to another on the product page: the can changes in place, and a chosen pack stays chosen
    if (mode === 'PRODUCT' && previous === 'PRODUCT' && this.routeSet && this.switchFlavor(productSlug)) return;
    // the scene starts in HOME mode and draws a frame while it is built: only an explicit earlier route counts
    const hadRoute = this.routeSet;
    this.routeMode = mode;
    this.routeSet = true;
    if (mode === 'HOME') this.loadRingLabels();
    else this.moments.forEach((moment) => moment.leave?.(this)); // the flavor letters stayed behind the product's text
    if (mode === 'MIX') this.labelled = Promise.all(FLAVORS.map((_, index) => this.labels.ensureAlbedo(index, 0)));
    this.pack?.reset();
    this.stagePackCount = 1;
    if (mode === 'MIX') {
      // any flavor can land in the pack: every 1k label now, and the sharper level for each as it is chosen
      FLAVORS.forEach((_, index) => void this.labels.ensureSurface(index));
      this.mixLoaded.fill(0);
    }
    // needed now (or soon): ask for the packs without waiting for the quiet moment
    if (hadRoute && !this.packsStarted && (mode === 'MIX' || mode === 'PRODUCT')) this.preparePacks(mode === 'MIX' ? 0 : 900);
    if (mode !== 'PRODUCT') return;

    const index = FLAVORS.findIndex((flavor) => flavor.id === productSlug);
    if (index !== -1) this.activeProductIndex = index;
    this.productViewerRotation = { x: 0, y: 0, targetX: 0, targetY: 0 };
    this.productTurn.value = 0;
    this.productTurn.target = 0;
    this.flavorTurn.t = 1;
    this.flavorTurn.next = -1;
    void this.labels.ensureSurface(this.activeProductIndex);
    // the small level first (preloaded by the page, ~120 KB): the can wears its label at once, then sharpens
    this.labelled = this.labels.ensureAlbedo(this.activeProductIndex, 0);
    void this.labels.ensureAlbedo(this.activeProductIndex, 1);
    if (this.wantsDetail4k()) void this.labels.ensureAlbedo(this.activeProductIndex, 2);

    // Prefer the can already in focus on the home scene; otherwise the nearest of that flavor.
    this.productCanIndex = this.nearestCan(this.activeProductIndex);

    const cameFromScene = hadRoute && previous === 'HOME' && this.hasRenderedHome;
    this.cans.forEach((can, i) => {
      const from = this.routeFrom[i];
      from.position.copy(can.position);
      from.quaternion.copy(can.quaternion);
      from.scale = cameFromScene && can.visible ? can.scale.x : 0;
    });
    this.routeCameraFrom.copy(this.camera.position);
    this.routeBlend = cameFromScene ? 0 : 0.35;
    // Arriving directly (not carried over from the home ring): the can rises into place with most of a turn,
    // instead of simply appearing. Skipped under reduced motion.
    if (!cameFromScene && !this.reducedMotion) {
      const from = this.routeFrom[this.productCanIndex];
      from.position.set(0, -9, 0);
      from.scale = PRODUCT_POSE.scale * 0.8;
      this.routeBlend = 0;
      this.productViewerRotation.y = -Math.PI * 1.4;
    }
  }

  /**
   * Pack picker on the product page: 1, 6, 12 or 24 cans. The pack you pick is the pack you see: the hero can for
   * one, a clipped six-pack, or a shrink-wrapped tray of 12 or 24 that assembles in its place (packDisplay.ts).
   */
  public setProductPack(count: number) {
    this.productPackCount = Math.max(1, Math.round(count));
    this.lastActivityAt = performance.now();
  }

  /** The can of a flavor nearest the one in focus on the home ring. */
  private nearestCan(flavorIndex: number) {
    const count = this.cans.length;
    const featured = ((Math.round(this.carousel.position / this.carousel.spacing) % count) + count) % count;
    let best = flavorIndex;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = flavorIndex; i < count; i += FLAVORS.length) {
      const distance = Math.min(Math.abs(i - featured), count - Math.abs(i - featured));
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    return best;
  }

  /** Product page: another flavor, same can. False when the flavor is unknown. */
  private switchFlavor(slug?: string) {
    const index = FLAVORS.findIndex((flavor) => flavor.id === slug);
    if (index < 0) return false;
    const turn = this.flavorTurn;
    turn.next = index;
    void this.labels.ensureSurface(index);
    // it starts to turn once the new label is here: it never lands on a blank can
    this.labelled = this.labels.ensureAlbedo(index, 0).then(() => {
      if (turn.next !== index) return;
      this.lastActivityAt = performance.now();
      if (this.reducedMotion || this.stagePackCount > 1) this.wearNextFlavor();
      else if (turn.t >= 1) turn.t = 0;
      void this.labels.ensureAlbedo(index, 1);
      if (this.wantsDetail4k()) void this.labels.ensureAlbedo(index, 2);
    });
    return true;
  }

  /** Swaps in the can that wears the chosen flavor, exactly where the current one is. */
  private wearNextFlavor() {
    const turn = this.flavorTurn;
    if (turn.next < 0) return;
    const from = this.routeFrom[this.productCanIndex];
    this.activeProductIndex = turn.next;
    this.productCanIndex = this.nearestCan(turn.next);
    const to = this.routeFrom[this.productCanIndex];
    if (to !== from) {
      to.position.copy(from.position);
      to.quaternion.copy(from.quaternion);
      to.scale = from.scale;
      from.scale = 0;
    }
    turn.next = -1;
  }

  /** Steps the flavor turn; returns the extra yaw it adds (one full turn, slow in and slow out). */
  private stepFlavorTurn(delta: number) {
    const turn = this.flavorTurn;
    if (turn.t >= 1) return 0;
    turn.t = Math.min(1, turn.t + delta / 0.95);
    this.lastActivityAt = performance.now();
    if (turn.t >= 0.5) this.wearNextFlavor();
    return turn.t < 1 ? smooth(smooth(turn.t)) * Math.PI * 2 : 0;
  }

  /**
   * The small label of every flavor. A phone shows three cans at a time, so it opens once those three wear theirs; the
   * other five follow once the entrance has played (or at the first touch), one behind the other.
   */
  private loadRingLabels() {
    const count = FLAVORS.length;
    const centre = this.carousel.getIndex();
    if (!this.isLowPower) {
      this.labelled = Promise.all(FLAVORS.map((_, index) => this.labels.ensureAlbedo(index, 0)));
      return;
    }
    const first = [centre, centre + 1, centre + count - 1].map((index) => this.labels.ensureAlbedo(index % count, 0));
    this.labelled = Promise.all(first);
    void this.labelled.then(async () => {
      await this.afterIntro();
      for (let step = 2; step <= count - 2; step += 1) await this.labels.ensureAlbedo((centre + step) % count, 0);
    });
  }

  public setInitialFlavor(index: number) {
    const normalized = ((index % FLAVORS.length) + FLAVORS.length) % FLAVORS.length;
    const position = normalized * this.carousel.spacing;
    this.carousel.position = position;
    this.carousel.target = position;
    this.carouselVelocity = 0;
    this.carousel.lastIndex = normalized;
    this.lastAccentIndex = -1;
    if (this.routeSet && this.routeMode === 'HOME') this.loadRingLabels();
  }

  /**
   * Narrow product pages: fit the can inside the DOM stage (top and height in CSS px at scroll 0).
   * Pass null on wide screens, where the can sits left of the panel instead.
   */
  public setProductStage(stage: { top: number; height: number } | null) {
    if (!stage || window.innerWidth >= 1024) {
      this.narrowPose = null;
      return;
    }
    const unitsPerPx = (2 * Math.tan(THREE.MathUtils.degToRad(PRODUCT_CAMERA.fov / 2)) * PRODUCT_CAMERA.z) / this.viewHeight;
    // The product camera tilts up by camRotX, which drops everything a little: lift the can to compensate.
    const tiltLift = Math.tan(0.04) * PRODUCT_CAMERA.z;
    const centerPx = stage.top + stage.height / 2;
    const canHeight = CAN.shellHeight + CAN.topHeight + CAN.bottomHeight;
    // the can fills its stage (capped at 1.3× it rendered small in the top strip of a phone, the stage half empty)
    const scale = THREE.MathUtils.clamp((0.88 * stage.height * unitsPerPx) / canHeight, 0.6, PRODUCT_POSE_NARROW.scale * 2.2);
    this.narrowPose = { ...PRODUCT_POSE_NARROW, y: (this.viewHeight / 2 - centerPx) * unitsPerPx + tiltLift, scale };
  }

  /** Product page scroll (in viewport heights); on narrow screens the can scrolls away with the hero. */
  public setProductScroll(progress: number) {
    this.productScroll = Math.max(0, progress);
  }

  /** 0 → 1 as the facts scroll in: the can turns with the page from its front to its facts panel. */
  public setProductTurn(amount: number) {
    this.productTurn.target = THREE.MathUtils.clamp(amount, 0, 1);
    this.lastActivityAt = performance.now();
  }

  public setProductExit(amount: number) {
    this.productExit = THREE.MathUtils.clamp(amount, 0, 1);
  }

  /** Turns the featured home can like a model viewer (radians). Ignored outside the home story. */
  public turnCan(deltaYaw: number, deltaPitch: number) {
    this.lastActivityAt = performance.now();
    if (this.routeMode !== 'HOME') return;
    const t = this.userTurn;
    t.targetYaw += deltaYaw;
    t.targetPitch = THREE.MathUtils.clamp(t.targetPitch + deltaPitch, -0.6, 0.6);
    t.lastInput = performance.now();
  }

  private updateUserTurn(delta: number, time: number) {
    const t = this.userTurn;
    if (time - t.lastInput > 3500) {
      // idle: settle back to the designed pose by the shortest way round
      t.targetYaw = Math.round(t.yaw / (Math.PI * 2)) * Math.PI * 2;
      t.targetPitch = 0;
    }
    const k = 1 - Math.exp(-(this.reducedMotion ? 30 : 7) * delta);
    t.yaw += (t.targetYaw - t.yaw) * k;
    t.pitch += (t.targetPitch - t.pitch) * k;
    if (time - t.lastInput > 3500 && Math.abs(t.yaw - t.targetYaw) < 1e-3 && Math.abs(t.pitch) < 1e-3) {
      t.yaw = 0;
      t.targetYaw = 0;
      t.pitch = 0;
    }
  }

  /** Drag-to-rotate on the product page. */
  public rotateProduct(deltaX: number, deltaY: number) {
    if (this.routeMode !== 'PRODUCT') return;
    this.productSpin = 0; // a hand on the can stops any spin
    this.lastActivityAt = performance.now();
    this.productViewerRotation.targetY += deltaX * 0.01;
    this.productViewerRotation.targetX = THREE.MathUtils.clamp(this.productViewerRotation.targetX + deltaY * 0.008, -1.05, 1.1); // far enough to look at the lid, and at the code on the base
  }

  /**
   * Release after a drag: the can keeps turning at the release speed (px per ms of pointer travel) and slows to a
   * stop. Off under reduced motion.
   */
  public flingProduct(velocityX: number) {
    if (this.routeMode !== 'PRODUCT' || this.reducedMotion) return;
    // same gain as the drag (0.01 rad per px), per second, capped at about two turns a second
    this.productSpin = THREE.MathUtils.clamp(velocityX * 1000 * 0.01, -12, 12);
  }

  private onResize = () => {
    if (!this.measureView()) return; // the address bar moved: nothing to reallocate
    const width = this.viewWidth;
    const height = this.viewHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    // a tablet turned on its side (or a window dragged past 1024 px) takes the other flavor-intro pose
    if (window.innerWidth < 1024 !== this.timelinePhone) {
      this.buildMasterTimeline();
      this.timelineSeekedAt = -1;
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    this.lastActivityAt = performance.now();
    this.pointer.x = e.clientX - window.innerWidth / 2;
    this.pointer.y = e.clientY - window.innerHeight / 2;
    const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
    const ndcY = -((e.clientY / window.innerHeight) * 2 - 1);
    const halfH = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.z;
    this.pointerLightTarget.x = ndcX * halfH * this.camera.aspect;
    this.pointerLightTarget.y = ndcY * halfH;
  };

  private onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      this.isRunning = false;
    } else {
      this.isRunning = true;
      this.lastTime = performance.now();
    }
  };

  // ───────────────────────── frame loop ─────────────────────────

  public animate = (now: number) => {
    this.reqId = requestAnimationFrame(this.animate);
    runScrollStep(now); // the page moves first, so the can is drawn where the page is and not where it was
    if (!this.isRunning || this.contextLost) return;
    // Plain pages (shop, bag, checkout, ...) cover the canvas with their own CSS backdrop (styles/pages.css): the
    // scene draws nothing there, which leaves the GPU, the battery and the main thread to the page. It picks up
    // again on the next frame after the route returns to the home story or a product.
    if (this.routeMode === 'PAGE') {
      this.lastTime = now;
      return;
    }
    // At rest (no scroll, pointer, drag or spin for 2.5 s, the camera settled on its pose) the scene only breathes:
    // 30 fps is plenty and halves the GPU work while someone is just looking. Any input restores full rate at once.
    this.idleThrottled =
      now - this.lastActivityAt > 2500 &&
      this.productSpin === 0 &&
      Math.abs(this.targetTimelineProgress - this.currentTimelineProgress) < 0.0005;
    if (this.idleThrottled) {
      if (now - this.lastPageFrameAt < 32) return;
      this.lastPageFrameAt = now;
    }
    const time = this.timeOverride ?? now;
    const rawDelta = (now - this.lastTime) / 1000;
    const delta = Math.min(rawDelta, 0.05);
    this.lastTime = now;
    this.governQuality(rawDelta, now);

    // Frame-rate independent damping keeps scroll, pointer and product motion consistent on 60 Hz,
    // high refresh and throttled mobile displays.
    const pointerBlend = damp(MOTION_RATE.focus, delta);
    this.pointer.smoothX += (this.pointer.x - this.pointer.smoothX) * pointerBlend;
    this.pointer.smoothY += (this.pointer.y - this.pointer.smoothY) * pointerBlend;
    this.updateUserTurn(delta, now);
    {
      const moved = this.sectionPosition - this.lastSectionPosition;
      const raw = delta > 0 && Math.abs(moved) < 5 ? moved / delta : 0; // the wrap to the top is not a movement
      this.lastSectionPosition = this.sectionPosition;
      const target = this.reducedMotion ? 0 : THREE.MathUtils.clamp(raw, -6, 6);
      this.scrollVelocity += (target - this.scrollVelocity) * (1 - Math.exp(-5 * delta));
    }

    // the camera trails the scroll a little (cinematic follow), never snapping to it. On touch Lenis already eases
    // the page (syncTouch), so a second full trail left the can a beat behind the thumb: follow it more closely there.
    // (3.5×: with the page now gliding in about a second, a looser follow left the can visibly behind the copy)
    // Lenis already smooths the scroll, and the reference seeks its timeline straight to it: a second damping stage here
    // left the can a beat behind the page. Native scroll (reduced motion, no Lenis) still needs the damping.
    const timelineBlend = document.documentElement.classList.contains('lenis')
      ? 1
      : damp(this.touchScroll ? MOTION_RATE.transition * 3.5 : MOTION_RATE.transition, delta);
    this.currentTimelineProgress += (this.targetTimelineProgress - this.currentTimelineProgress) * timelineBlend;
    if (Math.abs(this.targetTimelineProgress - this.currentTimelineProgress) <= 0.0001) {
      this.currentTimelineProgress = this.targetTimelineProgress;
    }
    this.seekTimeline(this.currentTimelineProgress);

    Object.assign(this.data, this.timelineData);
    this.fx.flash = 0;
    this.fx.burst = 0;
    const fo = this.featuredOffset;
    fo.rotX = 0;
    fo.posY = 0;
    fo.posZ = 0;
    fo.scale = 1;
    // a picked-up can lifts toward the camera and grows a little; let go, it settles back into the ring
    this.pickBlend += ((this.picked ? 1 : 0) - this.pickBlend) * damp(MOTION_RATE.focus, delta);
    if (this.picked) this.userTurn.lastInput = now;
    if (this.pickBlend > 0.001) {
      fo.posZ += 1.5 * this.pickBlend;
      fo.scale *= 1 + 0.06 * this.pickBlend;
    }
    this.stepLamps(delta, time);
    this.stepCarousel(delta, now);
    this.stepGlowRect(delta);
    if (this.routeMode === 'HOME') this.moments.forEach((moment) => moment.update(time * 0.001, this));
    if (this.routeMode === 'PRODUCT') this.renderProduct(delta, time);
    else if (this.routeMode === 'HOME') this.renderHome(delta, time, now);
    else this.renderMix(delta, time);
  };

  /** Critically damped spring: a soft, physical start and stop without a frame-rate dependent snap. */
  /** The studio's lamps, -1..1 across and up the frame: they swing after the pointer with weight (a critically damped
      spring, so a flick glides out and settles without a jump or a wobble, at any frame rate). */
  private readonly lamps = { x: 0, y: 0, vx: 0, vy: 0 };

  /** The lamp's place across the frame, -1..1. */
  public get lampX() {
    return this.lamps.x;
  }

  private stepLamps(delta: number, time: number) {
    const lamps = this.lamps;
    if (this.reducedMotion) {
      studioTurn.value = 0;
      return;
    }
    const targetX = THREE.MathUtils.clamp(this.pointer.x / (this.viewWidth / 2 || 1), -1, 1);
    const targetY = THREE.MathUtils.clamp(this.pointer.y / (this.viewHeight / 2 || 1), -1, 1);
    const dt = Math.min(delta, 0.05);
    const omega = 4.2; // settles in about a second
    const decay = Math.exp(-omega * dt);
    const dx = lamps.x - targetX;
    const dy = lamps.y - targetY;
    const tx = (lamps.vx + omega * dx) * dt;
    const ty = (lamps.vy + omega * dy) * dt;
    lamps.vx = (lamps.vx - omega * tx) * decay;
    lamps.vy = (lamps.vy - omega * ty) * decay;
    lamps.x = targetX + (dx + tx) * decay;
    lamps.y = targetY + (dy + ty) * decay;
    studioTurn.value = lamps.x * 0.75 + Math.sin(time * 0.00042) * 0.14; // and a slow drift when nobody moves
  }

  private stepCarousel(delta: number, now: number) {
    const springFrequency = 16;
    const springError = this.carousel.position - this.carousel.target;
    // physical flavor change: the camera eases back while the ring travels and settles as it stops
    const dollyTarget = this.reducedMotion ? 0 : Math.min(1.4, Math.abs(this.carouselVelocity) * 0.12) * this.data.wave;
    this.ringDolly += (dollyTarget - this.ringDolly) * (1 - Math.exp(-5 * delta));
    if (Math.abs(springError) > 0.0005) this.lastActivityAt = now; // the ring is travelling: full frame rate
    const springImpulse = this.carouselVelocity + springFrequency * springError;
    const springDecay = Math.exp(-springFrequency * delta);
    this.carousel.position = this.carousel.target + (springError + springImpulse * delta) * springDecay;
    this.carouselVelocity = (this.carouselVelocity - springFrequency * springImpulse * delta) * springDecay;
    if (Math.abs(springError) < 0.0005 && Math.abs(this.carouselVelocity) < 0.005) {
      this.carousel.position = this.carousel.target;
      this.carouselVelocity = 0;
    }
    const currentIdx = this.carousel.getIndex();
    if (currentIdx !== this.carousel.lastIndex) {
      this.carousel.listeners.forEach((cb) => cb({ index: currentIdx, previous: this.carousel.lastIndex }));
      this.carousel.lastIndex = currentIdx;
      if (!this.reducedMotion) this.spinStart = now;
      audioManager.play('change');
    }
    // One full turn of the focused can when the flavor changes.
    const spinT = (now - this.spinStart) / 900;
    // the ring itself slides to the new flavor (as in the reference): no extra full turn of the can
    this.spinOffset = 0;
    void spinT;
  }

  /** Accent colour wave: starts when the focused flavor changes, floods out from the focus can. */
  private updateAccent(flavorIndex: number, time: number) {
    const flavor = FLAVORS[flavorIndex % FLAVORS.length];
    if (this.lastAccentIndex < 0) {
      this.accentFrom.set(flavor.theme.secondary);
      this.accentTo.set(flavor.theme.secondary);
      this.wipeStart = -1e9;
    } else if (flavorIndex !== this.lastAccentIndex) {
      this.accentFrom.copy(this.accentTo);
      this.accentTo.set(flavor.theme.secondary);
      this.wipeStart = time;
    }
    this.lastAccentIndex = flavorIndex;
    const wipeT = Math.min(1, Math.max(0, (time - this.wipeStart) / (this.reducedMotion ? 1 : 1400)));
    this.stageParams.wipe = wipeT >= 1 ? 1 : 1 - (1 - wipeT) ** 3;
    this.stageParams.accentPrev.copy(this.accentFrom);
    this.stageParams.accent.copy(this.accentTo);
    this.stageParams.wipeOrigin.copy(this.focusScreen);
    this.glowColor.copy(this.accentTo);
  }

  private applyCamera(isMobile: boolean, time: number) {
    // scroll-speed feel: a fast flick widens the lens a touch (a sense of rush), easing back at rest
    const rush = this.reducedMotion || this.timelinePhone ? 0 : Math.min(2.2, Math.abs(this.scrollVelocity) * 0.9);
    this.camera.fov = this.data.fov + rush;
    this.camera.updateProjectionMatrix();
    // Phones are too narrow for the sideways orbit: keep the camera centred there.
    const lateral = isMobile ? 0 : 1;
    this.camera.position.set(
      this.data.camPosX * lateral,
      this.data.camPosY,
      // phones pull back for the ring and come in for a single can; blended, not stepped at wave 0.5 (the step
      // lunged the camera 4.5 units in one frame mid-transition, ballooning the can)
      (isMobile ? this.data.camPosZ + 2 + 4.5 * THREE.MathUtils.smoothstep(this.data.wave, 0.2, 0.8) : this.data.camPosZ) + this.ringDolly
    );
    // A whisper of idle sway keeps the camera alive without ever reading as motion.
    const sway = this.reducedMotion ? 0 : 1;
    this.camera.rotation.set(
      this.data.camRotX + Math.sin(time * 0.00031) * 0.0035 * sway,
      this.data.camRotY * lateral + Math.cos(time * 0.00027) * 0.004 * sway,
      this.data.camRotZ
    );
  }

  /** Writes the timeline's stage values and the focus can's screen position into the stage. */
  private updateStage(time: number, focus: THREE.Object3D | null) {
    const p = this.stageParams;
    const d = this.data;
    if (this.isLowPower) this.hemiLight.intensity = 0.14 + 0.5 * this.fillLight.intensity;
    p.time = time * 0.001;
    p.aspect = this.camera.aspect;
    p.horizon = THREE.MathUtils.clamp(0.5 - (0.5 * Math.tan(this.camera.rotation.x)) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), 0.05, 0.95);

    p.field = d.field;
    p.studio = d.studio;
    p.glow = d.glow;
    p.flash = this.fx.flash;
    p.burst = this.fx.burst;
    p.burstPos.copy(this.fx.burstPos);
    if (focus) {
      this.camera.updateMatrixWorld();
      this.tmpVector.setFromMatrixPosition(focus.matrixWorld).project(this.camera);
      this.focusScreen.set(this.tmpVector.x * 0.5 + 0.5, this.tmpVector.y * 0.5 + 0.5);
      // across the loop the light glides after the arriving can instead of jumping to it
      if (this.routeMode === 'HOME' && this.loopProgress > 0) p.glowPos.lerp(this.focusScreen, 0.12);
      else p.glowPos.copy(this.focusScreen);
    }
    this.stage.update(p);
  }

  private ensurePack() {
    return (this.pack ??= new PackDisplay(this.scene, FLAVORS.length, this.cheapCan, this.environments.metal.texture));
  }

  /** Mix your pack: the size (6, 12 or 24) and each slot's flavor slug (null for an empty slot). */
  public setMix(size: number, slots: (string | null)[]) {
    this.mixSize = size;
    this.mixSlots.fill(-1);
    slots.forEach((slug, k) => {
      if (k >= this.mixSlots.length || !slug) return;
      const flavor = FLAVORS.findIndex((item) => item.id === slug);
      this.mixSlots[k] = flavor;
      // a chosen flavor sharpens to its 2k label (once per flavor and visit)
      if (flavor >= 0 && !this.mixLoaded[flavor]) {
        this.mixLoaded[flavor] = 1;
        void this.labels.ensureAlbedo(flavor, 1);
      }
    });
    this.lastActivityAt = performance.now();
  }

  /** The page element the mix pack stands in (measured every frame, so it scrolls with the page); null clears it. */
  public setMixStage(element: HTMLElement | null) {
    this.mixStage = element;
  }

  /**
   * Mix your pack: the product studio (grey, lit from above), no single cans, and the pack standing in the page's
   * stage box: the tray or clip waits, each chosen flavor drops into its slot, and it closes when full.
   */
  private renderMix(delta: number, time: number) {
    this.cans.forEach((can) => (can.visible = false));
    this.reflections?.hideAll();
    Object.assign(this.data, { camRotX: 0.04, camRotY: 0, camRotZ: 0, floorY: -3.4, reflect: 0, glow: 1, wave: 0, swirl: 0, labelDim: 0, field: 0, studio: 1 });
    this.camera.fov = PRODUCT_CAMERA.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(PRODUCT_CAMERA.x, PRODUCT_CAMERA.y, PRODUCT_CAMERA.z);
    this.camera.rotation.set(this.data.camRotX, 0, 0);
    this.updateAccent(this.carousel.getIndex(), time);
    this.baseFill.intensity = 0.1;
    this.keyLight.intensity = 1.05;
    this.fillLight.intensity = 0.18;
    this.flashLight.intensity = 0;

    const pack = this.ensurePack();
    FLAVORS.forEach((_, index) => pack.setFlavorLabel(index, this.labels.get(index)));
    pack.setProductFlavor(0, '#e9e4d8', 'Your mix'); // the tray and clip print (cans take their own slot's flavor)
    if (this.packsReady) pack.updateMix(delta, this.mixSize, this.mixSlots, this.reducedMotion);
    if (pack.isAnimating) this.lastActivityAt = performance.now();

    // the stage box on screen → world units at the pack's depth (the camera's small tilt drops everything a little)
    const height = this.viewHeight;
    const unitsPerPx = (2 * Math.tan(THREE.MathUtils.degToRad(PRODUCT_CAMERA.fov / 2)) * PRODUCT_CAMERA.z) / height;
    const rect = this.mixStage?.getBoundingClientRect();
    const box = rect && rect.width > 0 ? rect : { left: this.viewWidth * 0.55, top: height * 0.25, width: this.viewWidth * 0.4, height: height * 0.5 };
    const x = (box.left + box.width / 2 - this.viewWidth / 2) * unitsPerPx;
    const y = (height / 2 - (box.top + box.height / 2)) * unitsPerPx + Math.tan(this.data.camRotX) * PRODUCT_CAMERA.z;
    const sway = this.reducedMotion ? 0 : Math.sin(time * 0.0005) * 0.08;
    pack.place(x, y, 0, sway, 0, box.width * unitsPerPx * 0.9, box.height * unitsPerPx * 0.9);
    this.keyLight.position.set(x - 4.2 + this.lamps.x * 6, y + 4.6 - this.lamps.y * 3, 3.6);
    this.keyLight.target.position.set(x, y, 0);
    this.keyLight.target.updateMatrixWorld();

    this.stageParams.glowPos.set((box.left + box.width / 2) / this.viewWidth, 1 - (box.top + box.height / 2) / height);
    this.updateStage(time, null);
    this.renderer.render(this.scene, this.camera);
  }

  private renderHome(delta: number, time: number, now: number) {
    const isMobile = this.viewWidth < 768;
    this.hasRenderedHome = true;
    this.applyCamera(isMobile, time);

    const closeUp = this.data.wave < 0.3 && this.data.swirl < 0.5;
    if (this.routeSet) this.streamLabels(this.carousel.getIndex(), closeUp);
    this.updateAccent(this.carousel.getIndex(), time);

    // Benefit label glow: flavor-coloured, one block at a time, damped.
    const glowTarget = this.benefitGlowIndex >= 0 ? 1 : 0;
    this.benefitGlowStrength += (glowTarget - this.benefitGlowStrength) * damp(MOTION_RATE.emphasize, delta);

    // a dim lift for the can bottoms the ring shows (at up to 0.9 every base read as bright white rings)
    // (the Zamzam chapter turns it into a soft warm light)
    this.baseFill.intensity = 0.06 + 0.2 * this.data.wave + 0.25 * this.zamzamLight;
    this.baseFill.color.setHex(SCENE_COLOR.baseFill).lerp(this.glowColor, 0.45).lerp(ZAMZAM_LIGHT, this.zamzamLight); // the flavor's light, bounced off the floor
    // Benefit chapters: a stronger front light so the active label block reads sharp and bright.
    this.keyLight.intensity = 1.05 + 0.6 * this.data.labelDim; // a real key on the featured can in every scene
    this.fillLight.intensity = 0.18 + 0.5 * this.data.labelDim;
    // Back light picks up the flavor colour, like a coloured gel behind a product shot, in the single-can chapters.
    // In the hero ring it stays neutral: a tinted back light re-coloured the edge glow of every can at once each time
    // the ring moved to another flavor.
    // (a touch of colour only, and none in the line-up: a tinted back light reads as a glow round every can)
    this.rimTint.copy(this.rimBase).lerp(this.glowColor, 0.25 * (1 - this.data.wave) * (1 - this.data.swirl));
    this.rimLight.color.lerp(this.rimTint, damp(MOTION_RATE.reveal, delta));

    // Arrival on a single-can chapter: a soft-box glint sweeps across the featured can, left to right. Not in the hero
    // ring: the glint is a directional light, so there it flashed every can in the line-up whenever the ring moved.
    const glintT = (now - this.spinStart) / 1100;
    const glintAmount = Math.max(0, 1 - this.data.wave * 1.5);
    if (glintT >= 0 && glintT < 1 && glintAmount > 0) {
      this.flashLight.intensity = Math.sin(Math.PI * glintT) ** 2 * 2.2 * glintAmount;
      this.flashLight.position.set(this.data.canPosX - 7 + glintT * 14, this.data.canPosY + 3, this.data.canPosZ + 6);
      this.flashLight.target.position.set(this.data.canPosX, this.data.canPosY, this.data.canPosZ);
      this.flashLight.target.updateMatrixWorld();
    } else if (this.flashLight.intensity !== 0) {
      this.flashLight.intensity = 0;
    }

    // Responsive carousel spacing
    const targetSpacing = isMobile ? CAROUSEL_CONFIG.spacingMobile : CAROUSEL_CONFIG.spacing;
    if (Math.abs(this.carousel.spacing - targetSpacing) > 0.005) {
      const ratio = this.carousel.position / (this.carousel.spacing || 1);
      this.carousel.spacing = targetSpacing;
      this.carousel.position = ratio * targetSpacing;
      this.carousel.target = Math.round(ratio) * targetSpacing;
    }

    // Key light follows the featured can so its top rim always catches the hot specular.
    const { x: pointerX, y: pointerY } = this.lamps;
    this.keyLight.position.set(this.data.canPosX - 4.2 + pointerX * 6, this.data.canPosY + 4.6 - pointerY * 3, this.data.canPosZ + 3.6);
    this.keyLight.target.position.set(this.data.canPosX, this.data.canPosY, this.data.canPosZ);
    this.keyLight.target.updateMatrixWorld();

    // Intro safety net: never leave the cans parked if the loader never reports.
    if (this.introArmedAt >= 0 && now - this.introArmedAt > 8000) this.playIntro();
    if (this.introStart > -1e8 && this.introStart < now - 4500) this.introStart = -1e9;

    this.layoutCans(delta, time, isMobile);
    this.updateCinema(now);
    this.reflections?.update(this.cans, this.data.floorY, this.data.reflect, this.reducedMotion);
    const focus = this.cans[this.featuredCanIndex()] ?? this.cans[0];
    this.updateStage(time, focus);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Each time the scroll settles on a single-can chapter a soft-box light sweeps across the can (the same glint as a
   * flavor change).
   */
  private updateCinema(now: number) {
    const speed = Math.abs(this.scrollVelocity);
    const nearest = Math.round(this.sectionPosition);
    const state = SCENE_STATES[SCENE_SEQUENCE[nearest]?.state];
    const settled = Math.abs(this.sectionPosition - nearest) < 0.04 && speed < 0.2;
    if (settled && nearest !== this.settledSection) {
      this.settledSection = nearest;
      if (state && state.wave === 0 && state.swirl === 0 && !this.reducedMotion) this.spinStart = now;
    } else if (Math.abs(this.sectionPosition - this.settledSection) > 0.5) {
      this.settledSection = -1;
    }
  }

  /** Positions every can for the current timeline state: hero ring, single feature or finale lineup. */
  private layoutCans(delta: number, time: number, isMobile: boolean) {
    const minX = this.cans.length * -0.5 * this.carousel.spacing;
    const maxX = this.cans.length * 0.5 * this.carousel.spacing;
    let maxHoverInfluence = 0;
    let bestHoverCanIndex = -1;
    // The finale row uses every can (two of each flavor), like a full shelf, as in the reference.
    const lineupCount = this.cans.length;
    const fo = this.featuredOffset;
    const loop = this.loopProgress;
    const rowExit = 15 * THREE.MathUtils.clamp(loop / (LOOP_CUT * 0.8), 0, 1) ** 2;
    const ringEntry = loop >= LOOP_CUT ? (loop - LOOP_CUT) / (1 - LOOP_CUT) : 1;

    this.cans.forEach((can, i) => {
      const target = i * this.carousel.spacing - this.carousel.position;
      const x = wrap(target, minX, maxX);
      const stepDist = Math.abs(x) / this.carousel.spacing;
      const centerWeight = Math.max(0, 1 - stepDist);
      const p = smooth(centerWeight);

      // Finale: every can on one tight, twisting row. Blends from the featured pose as swirl goes 0 → 1.
      if (this.data.swirl > 0.01) {
        const s = this.data.swirl;
        // the active flavor lands near the middle of the row
        const slot = LINEUP_SLOTS[(((i - this.carousel.getIndex() + 5) % lineupCount) + lineupCount) % lineupCount];
        const isFeatured = p > 0.4;
        const fromScale = isFeatured ? this.data.canScale : 0;
        can.visible = isFeatured || s > 0.25;
        const mobileK = isMobile ? 0.3 : 1; // phones: a big row across the middle of the frame, running off both edges as in the reference (it sat small in the top third, the lower half empty)
        // narrower desktop frames: the whole row grows (up to 1.35×; at 2× only three cans fit a narrow frame) so it still fills the frame and runs past both
        // edges, as in the reference, instead of floating small with empty space below
        // (only around the line-up itself: by the FAQ the row is back to 1×, so it still hangs into the top of the frame)
        const lineupWeight = Math.max(0, Math.min(1, 8 - this.sectionPosition));
        const rowK = isMobile ? 1 : 1 + (Math.min(1.35, Math.max(1, 1.9 / this.camera.aspect)) - 1) * lineupWeight;
        // Spacing from the cans' real size: neighbours keep about 12% of a diameter of air between them at any width
        // (the fixed 1.68-unit step was narrower than a can, so tilted neighbours passed through each other, worst on
        // phones where the row's positions shrank more than its cans).
        const finalScale = this.data.canScale * (isMobile ? 0.62 : rowK);
        const posK = mobileK * rowK;
        const spread = Math.max(1, (2 * CAN.radius * finalScale * 1.12) / (1.72 * posK));
        // Each can drops in on its own beat (back row first), with a small settle.
        const local = THREE.MathUtils.clamp((s - slot.delay * 0.7) / (1 - slot.delay * 0.7), 0, 1);
        const drop = (1 - landing(local)) * 9;
        const phase = this.canIdlePhase[i];
        const breath = this.reducedMotion ? 0 : Math.sin(time * 0.0008 + phase) * 0.014;
        can.position.set(
          this.data.canPosX * (1 - s) + slot.x * posK * spread * s,
          this.data.canPosY * (1 - s) + ((1 + (slot.y - 1) * spread) * posK + (isMobile ? LINEUP_PHONE_LIFT : 0) + breath + drop) * s + rowExit,
          this.data.canPosZ * (1 - s) + slot.z * rowK * spread * s
        );
        can.rotation.set(
          this.data.canRotX * (1 - s) + slot.rotX * s,
          this.data.canRotY * (1 - s) + slot.rotY * s,
          this.data.canRotZ * (1 - s) + slot.rotZ * s
        );
        const canScale = fromScale * (1 - s) + finalScale * s;
        can.scale.setScalar(canScale);
        can.userData.gloss = SATIN_GLOSS;
        setCanFocus(can, Math.round(Math.max(0.02, (isFeatured ? 1 - s : 0) + s * 0.95) * 100) / 100);
        this.applyLabelState(can, false);
        return;
      }

      // Feature editorial: one single large can; all others recede and are hidden.
      if (this.currentMode === 'feature-editorial' && this.data.wave < 0.15) {
        const isFeatured = p > 0.4;
        can.visible = isFeatured;
        if (!isFeatured) {
          can.position.set(0, -999, 0);
          return;
        }
        const featX = this.data.canPosX;
        let featY = this.data.canPosY;
        const featScale = this.data.canScale;
        let featRotX = this.data.canRotX;
        let featRotY = this.data.canRotY + this.data.canSpin;
        // every single-can chapter takes the timeline's own pose, as in the reference (its camera, lens and can numbers are
        // the chapter's state in sceneStates.ts), on every screen size
        // the ring hands this can over at wave 0.15: inertia and the idle float grow from zero there, so the
        // handover has no jump (they used to switch on at full strength, popping the can up mid-transition)
        const handover = THREE.MathUtils.smoothstep(0.15 - this.data.wave, 0, 0.12);
        featRotY += (this.pointer.smoothX / 1280) * this.tilt() + this.spinOffset;
        featRotY += this.userTurn.yaw;
        featRotX = featRotX + this.userTurn.pitch;
        // Between two chapters the can goes straight from one pose to the next, as the reference's timeline does (its
        // can turns from 15° to the benefits panel at 120°, and back: no extra turn). Ours used to add a full 360° turn
        // and a swing toward the lens, which showed the can's back mid-scroll.
        const featZ = this.data.canPosZ;
        let featRotZ = this.data.canRotZ;
        // inertia: the can leans back against a fast scroll and trails it slightly, then settles (pointer devices only:
        // under a finger the page already follows the touch, and a can that trails it reads as lag)
        const inertia = this.timelinePhone ? 0 : handover;
        featRotX -= this.scrollVelocity * 0.07 * inertia;
        featY += this.scrollVelocity * 0.12 * inertia;
        featRotX += (this.pointer.smoothY / 1280) * this.tilt();
        // A whole-can pose floats: a slow bob and a lazy quarter-sway of the label, so the can feels held in the air.
        // Benefit close-ups (labelDim) stay still so the lit block holds its place on screen.
        const float = this.reducedMotion ? 0 : (1 - this.data.labelDim) * handover;
        featY += Math.sin(time * 0.0009) * 0.09 * float;
        featRotY += Math.sin(time * 0.00045) * 0.16 * float;
        featRotZ += Math.sin(time * 0.0007 + 1.3) * 0.025 * float;
        // in the benefit chapters the label dims round the lit block (canModel) but the can keeps its reflections, so
        // the dark part still reads as metal
        can.userData.gloss = Math.round(SATIN_GLOSS * (1 - 0.15 * this.data.labelDim) * 50) / 50;
        setCanFocus(can, 1);
        this.applyLabelState(can, true);
        can.position.set(featX, featY + fo.posY, featZ + fo.posZ);
        can.rotation.set(featRotX + fo.rotX, featRotY, featRotZ);
        can.scale.setScalar(featScale * fo.scale);
        return;
      }

      const heroScale = (isMobile ? CAROUSEL_CONFIG.heroScaleMobile : CAROUSEL_CONFIG.heroScale) * this.heroFit;
      const ringRadius = isMobile ? CAROUSEL_CONFIG.ringRadiusMobile : CAROUSEL_CONFIG.ringRadius;
      const heroWeight = Math.max(0, 1 - stepDist * 1.15);
      const heroWeightSmooth = smooth(heroWeight);

      // Position on a shallow, symmetric arc; cans past the visible slots shrink away.
      const theta = x / ringRadius;
      const ringX = Math.sin(theta) * ringRadius;
      // as in the reference the ring curves toward the viewer at its edges (concave): side cans come a little closer
      // instead of receding, so the line-up wraps around the camera
      const ringZ = (1 - Math.cos(theta)) * ringRadius * (isMobile ? 0 : 0.45) + (Math.cos(theta) - 1) * ringRadius * (isMobile ? 1 : 0);
      const visibleSlots = isMobile ? CAROUSEL_CONFIG.visibleSlotsMobile : CAROUSEL_CONFIG.visibleSlots;
      const edge = Math.min(1, Math.max(0, (visibleSlots + 0.45 - stepDist) / 0.9));
      const edgeFade = smooth(edge);
      const ringArc = (isMobile ? CAROUSEL_CONFIG.ringArcMobile : CAROUSEL_CONFIG.ringArc) * Math.min(stepDist, isMobile ? 3 : visibleSlots) ** 2;
      // tilted ring: lower left of centre, higher right of it, level again at the edges (signed slots)
      const ringWave = (isMobile ? CAROUSEL_CONFIG.ringWaveMobile : CAROUSEL_CONFIG.ringWave) *
        Math.sin((Math.PI * x) / (this.carousel.spacing * CAROUSEL_CONFIG.ringWaveSlots)) * (1 - heroWeightSmooth);
      // neighbours a little smaller than the centre can (a product wall, as in the reference)
      const neighbourScale = CAROUSEL_CONFIG.neighbourScale + (1 - CAROUSEL_CONFIG.neighbourScale) * heroWeightSmooth;
      let canScale = heroScale * neighbourScale * (0.75 + 0.25 * edgeFade);
      // optional per-can jitter in height and lean (stable per can); off on desktop, where the fan is one clean line
      const scatter = (1 - heroWeightSmooth) * (isMobile ? CAROUSEL_CONFIG.scatterMobile : CAROUSEL_CONFIG.scatter);
      const scatterY = Math.sin(i * 2.37 + 0.8) * 0.3 * scatter;
      const scatterRoll = Math.sin(i * 1.71 + 2.1) * 0.22 * scatter;
      // The dive out of the ring (hero → flavor), scrubbed by the scroll. The focused can collapses onto the next
      // pose and lands on it exactly where the single-can layout takes over (wave 0.15), so there is no hand-off jump.
      // The neighbours keep their ring pose and the ring opens: they sweep outward and past the camera instead of
      // switching off, as in the reference.
      const isFocusCan = p > 0.4;
      const collapse = Math.min(1, Math.max(0, (1 - this.data.wave) / 0.85));
      const ringK = isFocusCan ? 1 - collapse : 1;
      let canPosX = ringX * ringK;
      let canPosY = (CAROUSEL_CONFIG.yBase + (isMobile ? 0.7 : 0) + this.heroLift + ringArc + ringWave + scatterY) * ringK;
      let canPosZ = (ringZ + CAROUSEL_CONFIG.heroLift * heroWeightSmooth - (1 - edgeFade) * 3) * ringK;

      const pitch = CAROUSEL_CONFIG.pitchNeighbour + (CAROUSEL_CONFIG.pitchX - CAROUSEL_CONFIG.pitchNeighbour) * heroWeightSmooth;
      let canRotX = pitch * ringK;
      let canRotY = (CAROUSEL_CONFIG.yawHeroY + theta * CAROUSEL_CONFIG.labelTurn * (1 - heroWeightSmooth)) * ringK;
      let canRotZ = (CAROUSEL_CONFIG.rollZ * heroWeightSmooth + Math.sin(theta) * CAROUSEL_CONFIG.neighbourLean + scatterRoll) * ringK;
      // Each side can tumbles on its own, as in the reference: some turn their sides or backs to the viewer and they
      // lean and pitch differently (stable per can, so the ring never jitters). The centre can stays as posed.
      const tumble = (1 - heroWeightSmooth) * ringK * (isMobile ? 0.5 : 1);
      // (±0.9 rad: some cans turn a side or their back to the viewer, as in the reference's ring; ±1.25 showed several
      // nutrition backs at once and read as busy text, ±0.35 left the ring a calm, forward-facing fan)
      canRotY += Math.sin(i * 2.13 + 0.4) * 0.9 * tumble;
      canRotX += Math.sin(i * 1.37 + 1.1) * 0.16 * tumble;
      canRotZ += Math.sin(i * 0.91 + 2.6) * 0.14 * tumble;
      // (scroll used to sway every side can against a fast flick, like hanging cans in a gust. Only the selected can
      // animates now: the focused can takes the scroll's pitch below, the side cans stay as posed.)

      // the focused can collapses onto the timeline's own single-can pose, where the single-can branch takes over
      const targetSectionScale = this.data.canScale;
      const targetSectionPosY = this.data.canPosY;
      const targetSectionPosX = this.data.canPosX;

      const exodus = smooth(collapse);
      can.visible = isFocusCan || (edgeFade > 0.02 && exodus < 0.97);

      // only the focused can collapses onto the single-can pose
      const collapseBlend = isFocusCan ? collapse : 0;
      canScale += (targetSectionScale - canScale) * collapseBlend;
      canPosY += (targetSectionPosY - canPosY) * collapseBlend;
      canPosZ += (this.data.canPosZ - canPosZ) * collapseBlend;
      canPosX += (targetSectionPosX - canPosX) * collapseBlend;

      // (the focused can travels straight to the flavor pose, as in the reference: a swing toward the lens with a roll
      // and a 33° twist used to be added here)
      // (the neighbours used to swing out to their sides and rush past the camera as the ring opened. Only the diving
      // can moves now: the others keep their ring pose and sink into the dark below, hidden once they are black.)

      // Depth falloff: the focused can is fully lit, neighbours step into the dark.
      // neighbours step back into the dark but keep their label colour (it was a near-black silhouette, so the
      // flavors beside the hero read as unlit shapes); only the centre can is fully lit
      // (raised again: at 0.14–0.3 the wall read as dull black shapes; now every label shows its colour and art,
      // stepping down gently with distance so the centre can still leads)
      // (0.52–0.74 still read as dull, dark cans next to the hero: now they keep most of their colour and gloss)
      // (leaving neighbours sink into the dark as they rush past, so the eye stays on the diving can)
      // (the reference: side cans step down into a dim, sharp read of their colour so the lit centre can leads; at
      // 0.74–0.92 every can was equally bright and the ring read as a flat shelf)
      // (round 4: the reference's side cans are near-black silhouettes, their label colour only a faint tint, with lit
      // chrome ends; the uFocus² falloff in the shader takes 0.34 to about 12% brightness)
      const ringFocus = ((0.3 + 0.08 * Math.max(0, 1 - stepDist / 3)) * edgeFade + 0.72 * heroWeightSmooth) * (1 - (isFocusCan ? 0.55 : 1) * exodus);
      const focus = Math.min(1, Math.max(ringFocus, p * collapseBlend));
      can.userData.gloss = SATIN_GLOSS;
      setCanFocus(can, Math.round(focus * 100) / 100);
      this.applyLabelState(can, p > 0.4);

      canRotX += this.data.canRotX * collapseBlend;
      canRotY += this.data.canRotY * collapseBlend;
      canRotZ += this.data.canRotZ * collapseBlend;
      canRotY += this.data.canSpin * p;
      canRotY += this.userTurn.yaw * p;
      canRotX += this.userTurn.pitch * p;
      if (!this.timelinePhone) canRotX -= this.scrollVelocity * 0.05 * p;
      // The focused can tilts toward the pointer.
      canRotY += this.spinOffset * p;
      canRotZ -= (this.pointer.smoothX / 1280) * this.tilt() * 0.6 * p;
      canRotX += (this.pointer.smoothY / 1280) * this.tilt() * p;

      // Per-can hover proximity: physical tilt, lift and z-push, exponentially damped.
      if (!isMobile && can.visible && this.data.wave > 0.3) {
        const dx = canPosX - this.camera.position.x - this.pointerLightTarget.x;
        const dy = canPosY - this.camera.position.y - this.pointerLightTarget.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const proximityRadius = this.carousel.spacing * 0.85;
        const rawInfluence = Math.max(0, 1 - dist / proximityRadius);
        const targetHover = this.reducedMotion ? 0 : rawInfluence * rawInfluence;
        this.canHoverInfluence[i] += (targetHover - this.canHoverInfluence[i]) * (1 - Math.exp(-8 * delta));
        const h = this.canHoverInfluence[i];
        if (h > maxHoverInfluence) {
          maxHoverInfluence = h;
          bestHoverCanIndex = i;
        }
        if (h > 0.01) {
          canRotX += -dy * 0.08 * h;
          // hover leans the can toward the pointer (no turn: the label's front stays square to the viewer)
          canRotZ -= dx * 0.03 * h;
          canPosY += h * 0.12;
          canPosZ += h * 0.35;
          canScale *= 1 + h * 0.06;
        }
      } else if (this.canHoverInfluence[i] > 0.001) {
        this.canHoverInfluence[i] *= 1 - Math.min(1, 6 * delta);
      }

      // Weight: the can's foot is carried by the ring, scroll and drag; its top and its liquid lag behind and settle.
      if (!this.reducedMotion && can.visible && delta > 0) {
        const t = this.canCarrier; // per can: previous x, previous z, smoothed vx, smoothed vz, seen-before flag
        const k = i * 5;
        const dx = canPosX - t[k];
        const dz = canPosZ - t[k + 1];
        if (t[k + 4] === 0 || !(Math.abs(dx) <= 2.5) || !(Math.abs(dz) <= 2.5)) {
          // first frame, a wrap round the ring or a jump between layouts: no acceleration to read, no stored swing
          this.canPhysics.reset(i);
          t[k + 2] = 0;
          t[k + 3] = 0;
          t[k + 4] = 1;
        } else {
          // low-passed speed, so one uneven frame is not read as a shove
          const blend = damp(30, delta);
          const vx = t[k + 2] + (dx / delta - t[k + 2]) * blend;
          const vz = t[k + 3] + (dz / delta - t[k + 3]) * blend;
          this.canPhysics.step(i, (vx - t[k + 2]) / delta, (vz - t[k + 3]) / delta, delta);
          t[k + 2] = vx;
          t[k + 3] = vz;
        }
        t[k] = canPosX;
        t[k + 1] = canPosZ;
        // every can keeps its state running, but only the selected can shows it: its weight on the way, the others stay
        // as posed (scaled by focus, so the swing hands over smoothly as the selection moves along the ring)
        canRotX += this.canPhysics.tiltX(i) * heroWeightSmooth;
        canRotZ += this.canPhysics.tiltZ(i) * heroWeightSmooth;
      } else if (this.canCarrier[i * 5 + 4] !== 0) {
        // hidden or reduced motion: forget the swing so it never reappears stale
        this.canCarrier[i * 5 + 4] = 0;
        this.canPhysics.reset(i);
      }

      // Idle micro-breathing so the selected can never feels frozen (the others hold still: only the selected can animates).
      if (can.visible && this.data.wave > 0.3 && !this.reducedMotion) {
        const phase = this.canIdlePhase[i];
        canPosY += Math.sin(time * 0.0008 + phase) * 0.025 * heroWeightSmooth;
        canRotZ += Math.cos(time * 0.00056 + phase) * 0.008 * heroWeightSmooth;
      }

      if (ringEntry < 1) {
        const local = THREE.MathUtils.clamp((ringEntry - Math.min(stepDist, 2) * 0.12) / 0.76, 0, 1);
        const below = (1 - local) ** 2.4;
        canPosY -= below * 9;
        canRotY += below * 1.8;
      }

      if (this.introStart > -1e8) {
        const rise = this.introProgress(time, stepDist);
        // held until the loader leaves
        if (this.introStart === Number.POSITIVE_INFINITY) can.visible = false;
        canPosY -= (1 - rise) * 7.5;
        canRotY += (1 - rise) * 2.2;
      }

      // featured-can offsets (opening, pick-up), weighted by how centred this can is
      canRotX += fo.rotX * p;
      canPosY += fo.posY * p;
      canPosZ += fo.posZ * p;
      canScale *= 1 + (fo.scale - 1) * p;

      can.position.set(canPosX, canPosY, canPosZ);
      can.rotation.set(canRotX, canRotY, canRotZ);
      can.scale.setScalar(canScale);
    });

    // Resonant chime when the pointer crosses onto another can.
    if (!isMobile && (this.data.wave > 0.3 || this.data.swirl > 0.5)) {
      if (maxHoverInfluence > 0.12 && bestHoverCanIndex !== -1) {
        if (this.lastHoveredCanIndex !== bestHoverCanIndex && time - this.lastHoverAudioTime > 80) {
          this.lastHoveredCanIndex = bestHoverCanIndex;
          this.lastHoverAudioTime = time;
          audioManager.playCanHover([330, 370, 415, 494, 554, 659][((bestHoverCanIndex % 6) + 6) % 6], 0.22);
        }
      } else if (maxHoverInfluence < 0.03) {
        this.lastHoveredCanIndex = -1;
      }
    }
    this.cans.forEach((can) => can.updateMatrixWorld(true));
  }

  /**
   * Product page pose: one large can, left of the purchase panel on desktop and above it on narrow
   * screens. Blends in from the captured home transforms.
   */
  private renderProduct(delta: number, time: number) {
    const isNarrow = this.viewWidth < 1024;
    // Phones: once the stage has scrolled away with the hero (the can lifts off the top), there is nothing moving to
    // draw behind the facts and reviews. Draw a few frames so the can clears the frame, then hold the last one until
    // the stage scrolls back (no GPU work, no battery, while reading). A pack still assembling keeps drawing.
    if (isNarrow && this.productScroll > 1.25 && !this.pack?.isAnimating) {
      this.offstageFrames += 1;
      if (this.offstageFrames > 4) return;
    } else {
      this.offstageFrames = 0;
    }
    const viewerBlend = 1 - Math.exp(-8 * delta);
    const rotation = this.productViewerRotation;
    if (this.productSpin !== 0) {
      rotation.targetY += this.productSpin * delta;
      this.productSpin *= Math.exp(-2.2 * delta);
      if (Math.abs(this.productSpin) < 0.05) this.productSpin = 0;
    }
    rotation.x += (rotation.targetX - rotation.x) * viewerBlend;
    rotation.y += (rotation.targetY - rotation.y) * viewerBlend;
    const scrollTurn = this.productTurn;
    scrollTurn.value += (scrollTurn.target - scrollTurn.value) * (this.reducedMotion ? 1 : viewerBlend);
    const facing = smooth(scrollTurn.value);
    const flavorYaw = this.stepFlavorTurn(delta);

    this.routeBlend += (1 - this.routeBlend) * damp(MOTION_RATE.settle, delta);
    const eased = smooth(this.routeBlend);

    // Same lens as the home scene so the can keeps its scale while travelling.
    // The same studio, lamps and metal as the hero, with the can standing over its own reflection.
    const wide = !isNarrow;
    const widePose = PRODUCT_POSE;
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(PRODUCT_CAMERA.fov / 2)) * PRODUCT_CAMERA.z * this.camera.aspect;
    const wideX = (PRODUCT_STAGE_CENTRE * 2 - 1) * halfWidth;
    const canFoot = (CAN.shellHeight / 2 + CAN.bottomHeight) * widePose.scale * 1.02;
    Object.assign(this.data, { camRotX: 0.04, camRotY: 0, camRotZ: 0, floorY: wide ? widePose.y - canFoot - 0.25 : -3.4, reflect: 0.45, glow: 1, wave: 0, swirl: 0, labelDim: 0, field: 0, studio: 1 });
    this.camera.fov = PRODUCT_CAMERA.fov;
    this.camera.updateProjectionMatrix();
    this.tmpVector.set(PRODUCT_CAMERA.x, PRODUCT_CAMERA.y, PRODUCT_CAMERA.z);
    this.camera.position.lerpVectors(this.routeCameraFrom, this.tmpVector, eased);
    this.camera.rotation.set(this.data.camRotX, 0, 0);

    this.widePose.x = wideX; // reused object: no allocation per frame
    // while the storage notice is up the can stands above it, a little smaller, and settles back when it closes
    this.noticeFit += (this.noticeCover - this.noticeFit) * (this.reducedMotion ? 1 : damp(MOTION_RATE.settle, delta));
    this.widePose.scale = PRODUCT_POSE.scale * (1 - this.noticeFit * 1.3);
    this.widePose.y = PRODUCT_POSE.y + this.noticeFit * Math.tan(THREE.MathUtils.degToRad(PRODUCT_CAMERA.fov / 2)) * PRODUCT_CAMERA.z;
    const pose = isNarrow ? this.narrowPose ?? PRODUCT_POSE_NARROW : this.widePose;
    const sway = this.reducedMotion ? 0 : Math.sin(time * 0.0006) * 0.03;
    const scrollLift = isNarrow ? this.productScroll * 7 : smooth(this.productExit) * 11;
    // A slow turntable sway (about 11 degrees either way) and a hair of roll, so the can feels held in light and its label
    // catches the key light from both sides; the old sway was under 2 degrees, which read as a still render.
    const idleYaw = this.reducedMotion ? 0 : Math.sin(time * 0.00052) * 0.19;
    const idleRoll = this.reducedMotion ? 0 : Math.sin(time * 0.0008 + 1.1) * 0.012;
    const factsYaw = (0.5 - (LABEL.panels.right[0] + LABEL.panels.right[1]) / 2) * Math.PI * 2 - pose.rotY;
    const leaving = isNarrow ? Math.min(1, this.productScroll) * 0.7 : 0; // phones: it turns away as it scrolls off
    // Turning the can also tips its lid into view, most at half a turn, and level again at the front. On a phone it is the
    // only way to see the lid (an up-and-down swipe scrolls the page).
    const tip = (0.5 - 0.5 * Math.cos(rotation.y)) * (isNarrow ? 0.55 : 0.3);
    this.tmpEuler.set(
      pose.rotX + THREE.MathUtils.clamp(rotation.x + tip, -1.05, 1.1) + facing * 0.05,
      pose.rotY + rotation.y + sway + idleYaw + factsYaw * facing + flavorYaw + leaving,
      pose.rotZ * (1 - 1.5 * facing) + idleRoll
    );
    this.tmpQuaternion.setFromEuler(this.tmpEuler);
    const flavor = FLAVORS[this.activeProductIndex];
    this.updateAccent(this.activeProductIndex, time);
    // the hero's lights, to the number (renderHome), so a can looks the same on both pages
    this.rimTint.copy(this.rimBase).lerp(this.glowColor, 0.25);
    this.rimLight.color.lerp(this.rimTint, damp(MOTION_RATE.reveal, delta));
    this.keyLight.intensity = 1.05;
    this.fillLight.intensity = 0.18;
    this.keyLight.position.set(pose.x - 4.2 + this.lamps.x * 6, pose.y + 4.6 - this.lamps.y * 3, 3.6);
    this.keyLight.target.position.set(pose.x, pose.y, 0);
    this.keyLight.target.updateMatrixWorld();
    this.baseFill.intensity = 0.1;
    this.baseFill.color.setHex(SCENE_COLOR.baseFill).lerp(this.glowColor, 0.45);

    // The chosen pack takes the hero can's place once the can has arrived: the can steps out, the pack assembles.
    // Pointing at a line of the facts brings the single can back (its label lights that line).
    const pack = this.ensurePack();
    const shownIndex = this.activeProductIndex;
    pack.setFlavorLabel(shownIndex, this.labels.get(shownIndex));
    pack.setProductFlavor(shownIndex, FLAVORS[shownIndex].theme.secondary, FLAVORS[shownIndex].name);
    // A pick made with the stage scrolled away (phones: the pack sizes sit below it) waits until the stage is back on
    // screen, so the pack always assembles in view instead of finishing off-screen.
    if (isNarrow ? this.productScroll < 0.35 : this.productExit < 0.2) this.stagePackCount = this.productPackCount;
    pack.update(delta, this.packsReady && this.routeBlend > 0.9 && this.benefitGlowIndex < 0 ? this.stagePackCount : 1, this.reducedMotion);
    if (pack.isAnimating) this.lastActivityAt = performance.now();
    // Packing swings the studio's lamps past the cans, and one more passes over the pack as it closes; a flavor change
    // gets the same pass over the turning can.
    if (!this.reducedMotion) studioTurn.value += pack.lightTurn;
    const pass = pack.closing > 0 && pack.closing < 1 ? pack.closing : this.flavorTurn.t < 1 ? this.flavorTurn.t : 0;
    this.flashLight.intensity = this.reducedMotion ? 0 : Math.sin(Math.PI * pass) ** 2 * 2;
    if (this.flashLight.intensity > 0) {
      this.flashLight.position.set(pose.x - 7 + pass * 14, pose.y + 4, 6);
      this.flashLight.target.position.set(pose.x, pose.y, 0);
      this.flashLight.target.updateMatrixWorld();
    }
    if (pack.group.visible) {
      // the pack fits between the screen edge and the purchase panel (wide) or the other edge (narrow), as fractions
      // of the screen width
      const left = isNarrow ? 0.06 : 0.055;
      const right = isNarrow ? 0.94 : 0.515;
      const packX = (left + right - 1) * halfWidth;
      const width = (right - left) * 2 * halfWidth;
      const height = pose.scale * (CAN.shellHeight + CAN.topHeight + CAN.bottomHeight) * (isNarrow ? 0.9 : 0.86);
      // the pack turns with the visitor's drag, and a little with the scroll
      pack.place(packX, pose.y + scrollLift + sway * 2, pose.z, rotation.y + sway + facing * 0.55, rotation.x, width, height);
    }
    const hero = smooth(pack.heroPresence);

    this.cans.forEach((can, i) => {
      const from = this.routeFrom[i];
      if (i === this.productCanIndex) {
        can.visible = hero > 0.01;
        this.tmpVector.set(pose.x, pose.y + scrollLift + sway * 2 - (1 - hero) * 1.6, pose.z);
        can.position.lerpVectors(from.position, this.tmpVector, eased);
        can.quaternion.slerpQuaternions(from.quaternion, this.tmpQuaternion, eased);
        const fromScale = from.scale || pose.scale * 0.85;
        can.scale.setScalar((fromScale + (pose.scale - fromScale) * eased) * (0.35 + 0.65 * hero));
        setCanFocus(can, 1);
        // Pointing at a line of the facts lights its block, with the rest of the label dimmed a little.
        const glowTarget = this.benefitGlowIndex >= 0 ? 1 : 0;
        this.benefitGlowStrength += (glowTarget - this.benefitGlowStrength) * damp(MOTION_RATE.emphasize, delta);
        const surface = getCanSurface(can);
        if (surface) {
          surface.uLabelDim.value = this.benefitGlowStrength * 0.55;
          surface.uGlowStrength.value = this.benefitGlowStrength;
          surface.uGlowColor.value.set(flavor.theme.secondary);
          surface.uGlowRect.value.copy(this.glowRect);
        }
      } else {
        // The rest of the ring clears out quickly so the featured can travels alone.
        const scale = from.scale * Math.max(0, 1 - eased * 3);
        can.visible = scale > 0.01;
        if (can.visible) {
          setCanFocus(can, Math.round(Math.max(0, 0.1 - eased) * 100) / 100);
          can.scale.setScalar(scale);
        }
      }
      can.updateMatrixWorld(true);
    });
    this.reflections?.update(this.cans, this.data.floorY, this.data.reflect, this.reducedMotion);
    this.updateStage(time, this.cans[this.productCanIndex]);
    this.renderer.render(this.scene, this.camera);
  }

  // ───────────────────────── teardown ─────────────────────────

  public dispose() {
    this.disposed = true;
    if (this.reqId) cancelAnimationFrame(this.reqId);
    window.clearTimeout(this.pickTimer);
    window.clearTimeout(this.contextTimer);
    this.removeEngagedListeners();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener(NOTICE_LAYOUT_EVENT, this.onNoticeLayout);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMoveDrag);
    this.canvas.removeEventListener('pointerup', this.onPointerUpDrag);
    this.canvas.removeEventListener('pointercancel', this.onPointerUpDrag);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.moments.forEach((moment) => moment.dispose());
    this.reflections?.dispose();
    this.pack?.dispose();
    this.stage.dispose();
    this.labels.dispose();
    this.environments.studio.dispose();
    this.environments.metal.dispose();
    this.cans.forEach(disposeCanMaterials);
    disposeCanGeometry();
    this.renderer.dispose();
    delete (window as unknown as { __GRIZZLY_SCENE__?: SceneManager }).__GRIZZLY_SCENE__;
  }
}

/** Ease-out with one small bounce: a can landing on the floor. */
function landing(t: number) {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
}

/**
 * Finale lineup, as in the reference: one tight, twisting row of every can (two of each flavor), packed can to can
 * at nearly one size along its length, low at the left (showing bottoms) and high at the right (showing lids), each
 * can leaning square to the row. The active flavor lands near the middle. `delay` staggers the drop, left to right.
 */
const LINEUP_SLOTS = Array.from({ length: CAN_COUNT }, (_, k) => {
  const last = CAN_COUNT - 1;
  const t = k - last / 2;
  return {
    x: t * 1.68,
    y: 1.0 + t * 0.36 - 0.014 * t * t, // rising, flattening toward the far end
    z: 0.8 - t * 0.25,
    rotX: -0.6 + (k / last) * 1.2, // (±0.8 swung tilted bottoms into the neighbouring can)
    rotY: -0.3,
    rotZ: 0.22,
    delay: (k / last) * 0.6,
  };
});
