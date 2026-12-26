import * as THREE from 'three';
import type { SceneManager } from '../sceneManager';
import type { SceneMoment } from './types';
import { audioManager } from '../../audio/audioManager';
import { LABEL } from '../../data/brand';
import { CAN } from '../canDimensions';

/**
 * Zamzam: the scroll is the water. As the chapter arrives, clear water climbs the frame like a photograph taken half
 * under the surface: the can breaks sideways at the waterline, its label stays sharp below it, light falls in shafts
 * from above. The line comes to rest over the lit block. Scroll on and it rises past the top of the frame: the page
 * goes under, and surfaces in the next chapter. Scroll back and the water drops.
 *
 * What moves it: the level follows the scroll; a damped spring turns the speed of the climb into slosh, so a flick
 * throws the surface about and a slow scroll barely wrinkles it; the pointer's lamp carries the shafts. The surface is
 * level with the world, so it leans when the camera rolls.
 *
 * WebGL: one quad drawn after everything else. It copies the finished frame and bends it, so what shows under water is
 * the real can under the real light. Colours are the canvas's own (already tone mapped), hence no tone mapping here.
 * Nothing runs outside the chapter. Reduced motion: the level still follows the scroll, the surface is still.
 * DOM: the chapter's copy, and the name in Arabic, which fills with gold at the same pace (home.css, --fill).
 */
const CHAPTER = 5; // section position of the Zamzam chapter (benefits-4)
const EMPTY = -0.12;
const OVERHEAD = 1.3;
/** How far above the lit block the water comes to rest, in frame heights. */
const REST_ABOVE_BLOCK = 0.13;

const FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uFrame;
  uniform vec2 uPixel;    // one pixel, in uv
  uniform float uAlpha;
  uniform float uTime;
  uniform float uAspect;
  uniform float uLevel;   // height of the surface at the middle of the frame (uv)
  uniform float uSlope;   // its lean
  uniform float uEnergy;  // how stirred the water is, 0..1
  uniform float uLamp;    // the lamp overhead, -1..1 across the frame
  uniform float uCanX;    // the can's place across the frame (uv)
  uniform float uCanHalf; // half its width
  uniform float uCanFoot; // and where it ends (uv)
  uniform float uBend;    // 1 = the water bends what is behind it, 0 = it only colours it

  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float noise(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }

  float surface(float x) {
    float swell = sin(x * 2.6 + uTime * 0.8) * 0.55 + sin(x * 6.1 - uTime * 1.25) * 0.28 + sin(x * 13.0 + uTime * 2.1) * 0.12;
    float chop = sin(x * 21.0 - uTime * 4.2) * 0.5 + sin(x * 34.0 + uTime * 5.6) * 0.3;
    return uLevel + uSlope * x + swell * (0.005 + 0.02 * uEnergy) + chop * 0.005 * uEnergy;
  }

  void main() {
    float x = (vUv.x - 0.5) * uAspect;
    float d = surface(x) - vUv.y; // depth under the surface, in frame heights
    float wet = smoothstep(-uPixel.y, uPixel.y, d);
    if (wet <= 0.0) discard;
    d = max(d, 0.0);

    // Where the water meets the glass it curls up in a lens: a narrow band that bends hard. Below it everything is
    // moved sideways by a whole number of pixels, so the can breaks at the line and its small print stays sharp.
    const float LIP = 0.03;
    float lip = 1.0 - clamp(d / LIP, 0.0, 1.0);
    float aside = floor(uBend * 0.02 / uAspect / uPixel.x) * uPixel.x;
    float ripple = sin(d * 90.0 - uTime * 2.4 + x * 5.0) * exp(-d * 26.0) * (0.0012 + 0.004 * uEnergy) * uBend;
    vec2 at = vUv + vec2(aside + ripple, lip * lip * 0.055);
    at = clamp(at, uPixel, 1.0 - uPixel);
    float split = lip * lip * 0.0035;
    vec3 col = lip > 0.0
      ? vec3(texture2D(uFrame, at + vec2(split, 0.0)).r, texture2D(uFrame, at).g, texture2D(uFrame, at - vec2(split, 0.0)).b)
      : texture2D(uFrame, at).rgb;

    // water takes the red out of light first, and gives back its own colour with distance
    col *= exp(-d * vec3(1.35, 0.5, 0.3));
    vec3 body = mix(vec3(0.004, 0.045, 0.085), vec3(0.05, 0.36, 0.47), exp(-d * 3.4));
    float side = abs(vUv.x - uCanX) / max(uCanHalf, 0.01);
    // open water: round and under the can, not over its label
    float open = max(smoothstep(0.8, 1.5, side), smoothstep(uCanFoot + 0.03, uCanFoot - 0.12, vUv.y));
    col += body * (0.16 + 0.62 * open) * (1.0 - exp(-d * 9.0) * 0.35);

    // shafts: the lamp overhead, broken up by the moving surface
    float reach = 0.55 + d;
    float ray = (x - uLamp * 0.5 * uAspect * 0.6) / reach;
    float shafts = noise(ray * 7.0 + uTime * 0.16) * noise(ray * 15.0 - uTime * 0.23 + 9.0);
    shafts = smoothstep(0.22, 0.75, shafts) * exp(-ray * ray * 1.1) * exp(-d * 2.3);
    col += vec3(0.55, 0.9, 1.0) * shafts * (0.12 + 0.3 * open);

    // the underside of the surface glows, then a thin bright edge where the lip catches the lamp
    float glitter = 0.45 + 0.55 * noise(x * 9.0 - uTime * 0.7);
    col += vec3(0.3, 0.72, 0.85) * exp(-d * 24.0) * 0.32 * glitter;
    float under = (d - 0.013) / 0.008;
    col *= 1.0 - 0.45 * exp(-under * under);
    float near = exp(-abs(x - uLamp * 0.5 * uAspect) * 1.1);
    col += vec3(0.86, 0.97, 1.0) * exp(-d / (uPixel.y * 1.8)) * (0.3 + 0.7 * near) * (0.55 + 0.45 * glitter);

    // air carried down by the can: a few bubbles that climb its sides, more when the water is stirred
    for (int i = 0; i < 12; i++) {
      float n = float(i);
      float life = fract(uTime * (0.07 + 0.05 * hash(n + 3.0)) + hash(n));
      float edge = (i - (i / 2) * 2 == 0 ? -1.0 : 1.0) * (1.03 + 0.5 * hash(n + 11.0) * life);
      vec2 b = vec2(uCanX + edge * uCanHalf + sin(life * 19.0 + n) * 0.004, life * uLevel);
      float r = 0.0022 + 0.0042 * hash(n + 5.0);
      vec2 q = (vUv - b) * vec2(uAspect, 1.0) / r;
      float l = dot(q, q);
      if (l < 1.6) {
        float ring = smoothstep(0.35, 0.9, l) * smoothstep(1.5, 0.95, l);
        float dot1 = smoothstep(0.12, 0.0, dot(q - vec2(-0.3, 0.35), q - vec2(-0.3, 0.35)));
        col += vec3(0.7, 0.95, 1.0) * (ring * 0.35 + dot1 * 0.8) * (0.45 + 0.55 * uEnergy) * smoothstep(0.0, 0.1, life);
      }
    }

    col += (hash(dot(gl_FragCoord.xy, vec2(0.0673, 0.4117))) - 0.5) / 255.0; // no bands in the dark
    gl_FragColor = vec4(col, wet * uAlpha);
  }
`;

const smooth = THREE.MathUtils.smoothstep;

export class ZamzamWater implements SceneMoment {
  private readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private frame: THREE.FramebufferTexture;
  private readonly size = new THREE.Vector2();
  private readonly origin = new THREE.Vector2();
  private readonly point = new THREE.Vector3();
  private level = EMPTY;
  private rest = 0.78;
  private energy = 0;
  private lean = 0;
  private leanSpeed = 0;
  private lastSeconds = 0;
  private sounded = false;

  constructor(host: SceneManager) {
    this.frame = this.makeFrame(4, 4);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uFrame: { value: this.frame },
        uPixel: { value: new THREE.Vector2(0.001, 0.001) },
        uAlpha: { value: 0 },
        uTime: { value: 0 },
        uAspect: { value: 1 },
        uLevel: { value: EMPTY },
        uSlope: { value: 0 },
        uEnergy: { value: 0 },
        uLamp: { value: 0 },
        uCanX: { value: 0.5 },
        uCanHalf: { value: 0.12 },
        uCanFoot: { value: 0.2 },
        uBend: { value: 1 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2000; // last: it bends the finished picture
    this.mesh.visible = false;
    // By now the rest of the frame is drawn: keep a copy to look at through the water.
    this.mesh.onBeforeRender = (renderer) => {
      if (renderer.getRenderTarget()) return;
      renderer.getDrawingBufferSize(this.size);
      const { x: width, y: height } = this.size;
      if (this.frame.image.width !== width || this.frame.image.height !== height) {
        this.frame.dispose();
        this.frame = this.makeFrame(width, height);
        this.material.uniforms.uFrame.value = this.frame;
        this.material.uniforms.uPixel.value.set(1 / width, 1 / height);
        this.material.uniformsNeedUpdate = true;
      }
      renderer.copyFramebufferToTexture(this.origin, this.frame);
    };
    host.scene.add(this.mesh);
  }

  private makeFrame(width: number, height: number) {
    const texture = new THREE.FramebufferTexture(width, height);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    return texture;
  }

  update(seconds: number, scene: SceneManager) {
    const p = scene.sectionPosition;
    const delta = Math.min(0.05, Math.max(0.001, seconds - this.lastSeconds));
    this.lastSeconds = seconds;

    const present = smooth(p, CHAPTER - 0.62, CHAPTER - 0.2) * (1 - smooth(p, CHAPTER + 0.55, CHAPTER + 0.85));
    scene.zamzamLight = present;
    const climb = smooth(p, CHAPTER - 0.62, CHAPTER - 0.08);
    const dive = smooth(p, CHAPTER + 0.12, CHAPTER + 0.6);
    const target = THREE.MathUtils.lerp(THREE.MathUtils.lerp(EMPTY, this.rest, climb), OVERHEAD, dive);

    const before = this.level;
    this.level += (target - before) * (1 - Math.exp(-7 * delta));
    const alpha = 1 - smooth(p, CHAPTER + 0.55, CHAPTER + 0.85);
    this.mesh.visible = alpha > 0.003 && this.level > EMPTY + 0.02;
    if (!this.mesh.visible) {
      scene.waterOnCan = 0;
      this.energy = this.lean = this.leanSpeed = 0;
      this.sounded = false;
      return;
    }

    // Slosh: the climb stirs the water; the surface swings about level and calms down over a couple of seconds.
    const still = scene.reducedMotion;
    const speed = still ? 0 : (this.level - before) / delta;
    this.energy += (Math.min(1, Math.abs(speed) * 1.3) - this.energy) * (1 - Math.exp(-(Math.abs(speed) * 1.3 > this.energy ? 9 : 1.1) * delta));
    this.leanSpeed += (-22 * this.lean - 1.9 * this.leanSpeed + speed * 0.9) * delta;
    this.lean += this.leanSpeed * delta;
    if (!this.sounded && climb > 0.9) {
      this.sounded = true;
      if (!still) audioManager.play('drop');
    }

    const u = this.material.uniforms;
    u.uAlpha.value = alpha;
    u.uTime.value = still ? 1.3 : seconds;
    u.uAspect.value = scene.camera.aspect;
    u.uLevel.value = this.level;
    // straightened out before it fades, or the bent picture and the real one would show side by side
    u.uBend.value = 1 - smooth(p, CHAPTER + 0.3, CHAPTER + 0.55);
    u.uSlope.value = Math.tan(-scene.camera.rotation.z) + this.lean * 0.35;
    u.uEnergy.value = this.energy;
    u.uLamp.value = still ? -0.25 : scene.lampX;

    // where the can and its lit block stand on screen (last frame's pose: one frame late is invisible)
    const can = scene.cans[scene.featuredCanIndex()];
    if (can?.visible && can.position.y > -100) {
      const [, v0, , v1] = LABEL.benefitBlocks[3];
      const y = ((v0 + v1) / 2 - 0.5) * CAN.shellHeight;
      this.point.set(0, y, 0).applyMatrix4(can.matrixWorld).project(scene.camera);
      const canX = this.point.x * 0.5 + 0.5;
      u.uCanX.value = canX;
      if (Math.abs(p - CHAPTER) < 0.12) this.rest = THREE.MathUtils.clamp(this.point.y * 0.5 + 0.5 + REST_ABOVE_BLOCK, 0.4, 0.86);
      this.point.set(0, -(CAN.shellHeight / 2 + CAN.bottomHeight), 0).applyMatrix4(can.matrixWorld).project(scene.camera);
      const foot = this.point.y * 0.5 + 0.5;
      u.uCanFoot.value = foot;
      // the moving light starts on the can as the surface climbs its wall, not before
      scene.waterOnCan = alpha * smooth(this.level, foot + 0.04, foot + 0.34);
      const distance = scene.camera.position.distanceTo(can.position);
      u.uCanHalf.value = (CAN.radius * can.scale.x) / (distance * Math.tan(THREE.MathUtils.degToRad(scene.camera.fov / 2)) * 2 * scene.camera.aspect);
    }

    // the colour field behind the can steps back: the water brings its own light
    const d = scene.data;
    d.field *= 1 - 0.7 * present;
    d.glow *= 1 - 0.6 * present;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.frame.dispose();
  }
}
