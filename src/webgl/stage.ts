import * as THREE from 'three';

/**
 * The place the cans stand in: a dark photo studio, black overhead, whose wall sweeps down into a grey satin
 * floor with no line between them. One neutral lamp shines from above; the flavor colour appears only as light close
 * to the can and in the floor under it, and everything falls to near-black at the edges of the frame.
 *
 * Two looks, blended by the scroll timeline (sceneStates.ts):
 *   studio  the wide shots (hero, line-up, FAQ, product): overhead lamp, wall, floor
 *   field   the close-ups (flavor, benefits, tagline): the flavor's light alone, right behind the can
 *
 * One opaque full-screen quad drawn first, straight to the canvas. It is deliberately small: gradients and
 * three noise reads. (It used to be a night landscape of ~375 lines whose moon, aurora, clouds and mountains
 * were switched off everywhere but still compiled, which froze the page for eight seconds on a first visit.)
 */
const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

/** The backdrop: the same quad on the far plane, so anything already drawn hides it. */
const BACKDROP_VERTEX = FULLSCREEN_VERTEX.replace('0.0, 1.0)', '1.0, 1.0)');

const NOISE = /* glsl */ `
  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y);
  }
`;

const STAGE_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform float uHorizon;
  uniform vec3 uAccent;
  uniform vec3 uAccentPrev;
  uniform float uWipe;        // 0..1 the new flavor's light spreading out from the can
  uniform vec2 uWipeOrigin;
  uniform float uStudio;
  uniform float uField;
  uniform float uGlow;
  uniform vec2 uGlowPos;      // the focused can on screen
  uniform float uFlash;
  ${NOISE}

  void main() {
    vec2 uv = vUv;
    vec2 toCan = (uv - uGlowPos) * vec2(uAspect, 1.0);

    // a change of flavor spreads outward from the can
    float reach = uWipe * 2.4;
    float inside = 1.0 - smoothstep(reach - 0.45, reach, length((uv - uWipeOrigin) * vec2(uAspect, 1.0)));
    vec3 accent = mix(uAccentPrev, uAccent, inside);
    // the light carries a little white, so a strong colour reads as a lamp and not as paint
    vec3 lamp = mix(accent, vec3(dot(accent, vec3(0.3, 0.55, 0.15))) + 0.08, 0.16);

    vec3 col = vec3(0.0);

    if (uStudio > 0.001) {
      float x = (uv.x - uGlowPos.x) * uAspect;
      float y = uv.y - uHorizon; // over the floor: positive, on it: negative
      vec3 neutral = vec3(0.92, 0.96, 1.0);

      // the sweep: black overhead, the wall catching a little more light as it nears the floor, then the floor itself,
      // brightest in front of the can and sinking away toward the viewer. One smooth curve, so no horizon line shows.
      float rise = 1.0 - smoothstep(-0.10, 0.62, y);
      float fall = smoothstep(-uHorizon - 0.16, -0.10, y);
      float across = exp(-x * x * 0.62);
      float sweep = rise * rise * mix(0.5, 1.0, fall) * (0.22 + 0.78 * across);
      col += neutral * 0.052 * sweep * mix(0.45, 1.0, uGlow) * uStudio;

      // the lamp: a wide, soft beam from above the frame, drifting a little like dust in still air
      float drop = 1.08 - uv.y;
      float beam = exp(-pow(abs(x) / (0.12 + 0.52 * drop), 2.0) * 2.0) * exp(-drop * 2.1);
      beam *= 0.8 + 0.4 * vnoise(vec2(x * 1.6 + uTime * 0.03, uv.y * 1.2 - uTime * 0.045));
      col += neutral * 0.02 * beam * uGlow * uStudio;

      // the flavor's light: a tight halo behind the can, and its pool on the floor below
      vec2 back = toCan * vec2(1.15, 0.72);
      col += lamp * (0.085 * exp(-dot(back, back) * 15.0) + 0.014 * exp(-dot(back, back) * 4.0)) * uGlow * uStudio;
      float depth = clamp(-y / max(uHorizon, 0.05), 0.0, 1.0);
      vec2 pool = vec2(x * mix(1.0, 0.72, depth), (depth - 0.52) * 0.95);
      float satin = 0.9 + 0.2 * vnoise(vec2(x * 2.2, depth * 9.0)); // the floor's finish, barely there
      col += lamp * 0.07 * exp(-dot(pool, pool) * 6.5) * smoothstep(0.0, 0.25, depth) * satin * uGlow * uStudio;
    }

    if (uField > 0.001) {
      // the can's own light: a hot core the can hides, a broad body of colour, dark edges
      float d2 = dot(toCan * vec2(0.8, 1.0), toCan * vec2(0.8, 1.0));
      vec3 field = accent * 0.014 + vec3(0.002, 0.002, 0.003);
      field += accent * 0.13 * exp(-d2 * 3.6);
      field += lamp * 0.24 * exp(-d2 * 11.0);
      field *= 0.94 + 0.12 * vnoise(vec2(uv.x * uAspect * 1.1 + uTime * 0.02, uv.y * 1.5 - uTime * 0.015));
      col += field * uField;
    }

    col += vec3(0.85, 0.92, 1.0) * uFlash * 0.12 * exp(-dot(toCan, toCan) * 2.5);

    // corners fall away
    vec2 edge = (uv - 0.5) * vec2(1.0, 1.1);
    col *= 1.0 - 0.6 * smoothstep(0.32, 0.86, length(edge));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // half a step of noise, so the long dark gradients never band
    gl_FragColor.rgb += (hash21(gl_FragCoord.xy + 7.0) + hash21(gl_FragCoord.xy + 91.0) - 1.0) / 255.0;
  }
`;

/** Cold vapour rolling out of an opened can (moments/canCrack.ts). Only drawn while it plays. */
const VAPOUR_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform float uBurst;
  uniform vec2 uBurstPos;
  ${NOISE}
  void main() {
    vec2 q = (vUv - uBurstPos) * vec2(uAspect, 1.0);
    float curl = vnoise(q * 5.0 + vec2(uTime * 0.25, -uTime * 0.5)) * 0.6 + vnoise(q * 12.0 - vec2(0.0, uTime * 0.9)) * 0.4;
    float radius = 0.06 + uBurst * 0.55;
    float body = smoothstep(radius, radius * 0.1, length(q * vec2(1.0, 0.8)) + (curl - 0.5) * 0.22);
    float a = body * smoothstep(0.25, 0.8, curl) * min(1.0, uBurst * 1.4) * 0.5;
    gl_FragColor = vec4(mix(vec3(0.35, 0.4, 0.48), vec3(0.85, 0.9, 0.96), curl), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface StageParams {
  time: number;
  aspect: number;
  /** Screen height (0..1) of the horizon. */
  horizon: number;
  /** Camera travel (world units plus scroll), for the ridge's parallax. */

  accent: THREE.Color;
  accentPrev: THREE.Color;
  wipe: number;
  wipeOrigin: THREE.Vector2;
  burst: number;
  burstPos: THREE.Vector2;
  flash: number;
  glow: number;
  glowPos: THREE.Vector2;
  /** The close-ups' look: the flavor's light alone. */
  field: number;
  /** The wide shots' look: backlight, ridge and floor. */
  studio: number;
}

export class Stage {
  /** Drawn first. */
  readonly background: THREE.Mesh;
  /** Drawn last, over the cans (hidden unless a can is being opened). */
  readonly foreground: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly vapour: THREE.ShaderMaterial;
  private readonly geometry = new THREE.PlaneGeometry(2, 2);

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: STAGE_FRAGMENT,
      // drawn after the cans, at the far plane: the graphics chip skips every pixel a can already covers
      depthTest: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAspect: { value: 1.6 },
        uHorizon: { value: 0.4 },

        uAccent: { value: new THREE.Color() },
        uAccentPrev: { value: new THREE.Color() },
        uWipe: { value: 1 },
        uWipeOrigin: { value: new THREE.Vector2(0.5, 0.5) },
        uStudio: { value: 1 },
        uField: { value: 0 },
        uGlow: { value: 1 },
        uGlowPos: { value: new THREE.Vector2(0.5, 0.5) },
        uFlash: { value: 0 },
      },
    });
    this.background = new THREE.Mesh(this.geometry, this.material);
    this.background.frustumCulled = false;
    this.background.renderOrder = 900;

    this.vapour = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: VAPOUR_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAspect: { value: 1.6 },
        uBurst: { value: 0 },
        uBurstPos: { value: new THREE.Vector2(0.5, 0.5) },
      },
    });
    this.foreground = new THREE.Mesh(this.geometry, this.vapour);
    this.foreground.frustumCulled = false;
    this.foreground.renderOrder = 1000;
    this.foreground.visible = false;
  }

  update(p: StageParams) {
    const u = this.material.uniforms;
    u.uTime.value = p.time;
    u.uAspect.value = p.aspect;
    u.uHorizon.value = p.horizon;

    u.uAccent.value.copy(p.accent);
    u.uAccentPrev.value.copy(p.accentPrev);
    u.uWipe.value = p.wipe;
    u.uWipeOrigin.value.copy(p.wipeOrigin);
    u.uStudio.value = p.studio;
    u.uField.value = p.field;
    u.uGlow.value = p.glow;
    u.uGlowPos.value.copy(p.glowPos);
    u.uFlash.value = p.flash;

    this.foreground.visible = p.burst > 0.01;
    if (this.foreground.visible) {
      const v = this.vapour.uniforms;
      v.uTime.value = p.time;
      v.uAspect.value = p.aspect;
      v.uBurst.value = p.burst;
      v.uBurstPos.value.copy(p.burstPos);
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.vapour.dispose();
  }
}
