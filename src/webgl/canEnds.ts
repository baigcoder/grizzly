import * as THREE from 'three';
import { studioTurn, turnedMarks } from './liveLight';

/**
 * What is pressed into and printed on a can's bare ends: the lid's sunk panel, the scored drinking opening, the rivet's
 * seat; the base's ink-jet code. Drawn once in code (no download) and shared by every can.
 *
 * Each picture is laid flat over the end, seen from outside, and read by position, so the turned geometry needs no UVs:
 *   R, G  slope of the surface along the can's x and z (0.5 = flat): bends the reflections as real pressed metal does
 *   B     darkness: the shadow in a groove and under the tab, or ink
 * Slopes and not a bump map: three works a bump out from neighbouring screen pixels, which broke up into white specks.
 */

/** The drinking opening, in lid coordinates (+z is the nose of the tab, where one drinks). */
export const MOUTH = { z: 0.335, halfWidth: 0.25, halfDepth: 0.19 } as const;
const LID_SPAN = 1.4;
const BASE_SPAN = 0.8;

/** Signed distance to an ellipse (close enough near its edge). */
function ellipse(x: number, z: number, a: number, b: number) {
  const k = Math.hypot(x / a, z / b);
  const g = Math.hypot(x / (a * a), z / (b * b));
  return g < 1e-6 ? -Math.min(a, b) : (k * (k - 1)) / g;
}

/** Signed distance to an egg on the z axis: a circle of radius r1 at z1 blended to one of r2 at z2 (z2 > z1). */
function egg(x: number, z: number, z1: number, r1: number, z2: number, r2: number) {
  const h = z2 - z1;
  const px = Math.abs(x);
  const pz = z - z1;
  const b = (r1 - r2) / h;
  const a = Math.sqrt(1 - b * b);
  const k = -b * px + a * pz;
  if (k < 0) return Math.hypot(px, pz) - r1;
  if (k > a * h) return Math.hypot(px, pz - h) - r2;
  return px * a + pz * b - r1;
}

const line = (d: number, width: number) => Math.exp(-((d / width) ** 2));
const step = (d: number, soft: number) => THREE.MathUtils.smoothstep(d, -soft, soft);

/** Height of the lid's surface (world units) and how dark it is, at a point of the panel. */
function lidAt(x: number, z: number, out: { height: number; dark: number }) {
  const mouth = ellipse(x, z - MOUTH.z, MOUTH.halfWidth, MOUTH.halfDepth);
  const panel = egg(x, z, -0.32, 0.27, 0.2, 0.385);
  const well = ellipse(x, z + 0.36, 0.15, 0.13);
  const rivet = Math.hypot(x, z);
  const tab = egg(x, z, -0.27, 0.2, 0.03, 0.15);
  out.height =
    -0.02 * (1 - step(panel, 0.026)) - // the sunk panel round tab and opening
    0.01 * line(mouth, 0.013) + // the score the opening tears along
    0.012 * line(mouth + 0.062, 0.02) - // the stiffening bead inside it
    0.02 * (1 - step(well, 0.05)) - // room for a finger under the ring
    0.008 * line(rivet - 0.088, 0.012);
  out.dark = Math.min(
    0.85,
    0.6 * line(mouth, 0.009) + 0.14 * line(panel, 0.02) + 0.5 * (1 - step(tab - 0.012, 0.05)) + 0.3 * line(rivet - 0.088, 0.012)
  );
}

function finish(data: Uint8Array<ArrayBuffer>, size: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function drawLid(size: number): THREE.DataTexture {
  const heights = new Float32Array(size * size);
  const data = new Uint8Array(size * size * 4);
  const unit = LID_SPAN / size;
  const point = { height: 0, dark: 0 };
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const k = j * size + i;
      const x = (i + 0.5) * unit - LID_SPAN / 2;
      const z = (j + 0.5) * unit - LID_SPAN / 2;
      if (x * x + z * z > 0.4) continue; // outside the flat panel: plain metal
      lidAt(x, z, point);
      heights[k] = point.height;
      data[k * 4 + 2] = point.dark * 255;
    }
  }
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const k = j * size + i;
      const inside = i > 0 && j > 0 && i < size - 1 && j < size - 1;
      const slope = (step1: number) => (inside ? (heights[k + step1] - heights[k - step1]) / (2 * unit) : 0);
      data[k * 4] = THREE.MathUtils.clamp(128 + slope(1) * 127, 0, 255);
      data[k * 4 + 1] = THREE.MathUtils.clamp(128 + slope(size) * 127, 0, 255);
      data[k * 4 + 3] = 255;
    }
  }
  return finish(data, size);
}

/**
 * The code on the base, as a line printer jets it: dots of black ink. Nothing here is a real batch: the maker's own
 * date and lot replace the noughts. The square code is a true QR code of the address printed on the label.
 */
const BASE_LINES = ['BEST BEFORE 00/0000', 'LOT 000000 SAMPLE'];
const QR_ROWS = 'jtzzz a5zr5 ek5lp ej9lp ejdr1 a5vsx jvfy7 1gxs ip5ms gn875 do2qv e4e2q 3puy3 4tx6x bfpif 7v68i cql88 2iaj jvp0b a6v4q ek64a ej1rw ekq35 a7tju jw6cj'.split(' ');
/** 5 × 7 dots, a row per number, leftmost dot = 16. */
const DOTS: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], '0': [14, 17, 19, 21, 25, 17, 14], '/': [1, 1, 2, 4, 8, 16, 16],
};

function drawBase(size: number): THREE.DataTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(size * size * 4);
  if (ctx) {
    ctx.fillStyle = 'white';
    const unit = size / BASE_SPAN;
    // towards the back of the dome: from the hero's low angle the ring the can stands on hides the front half
    const module = (0.32 / QR_ROWS.length) * unit;
    QR_ROWS.forEach((row, r) => {
      const bits = parseInt(row, 36);
      for (let c = 0; c < QR_ROWS.length; c += 1) {
        if (!((bits >> (QR_ROWS.length - 1 - c)) & 1)) continue;
        ctx.fillRect(size / 2 + (c - QR_ROWS.length / 2) * module, size / 2 + 0.05 * unit + r * module, module + 0.4, module + 0.4);
      }
    });
    const pitch = 0.0058 * unit;
    BASE_LINES.forEach((text, n) => {
      const left = size / 2 - ((text.length * 6 - 1) * pitch) / 2;
      const top = size / 2 + (-0.23 + n * 0.06) * unit;
      [...text].forEach((letter, k) => {
        (DOTS[letter] ?? []).forEach((row, y) => {
          for (let x = 0; x < 5; x += 1) {
            if (!((row >> (4 - x)) & 1)) continue;
            ctx.beginPath();
            ctx.arc(left + (k * 6 + x) * pitch, top + y * pitch, pitch * 0.66, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      });
    });
    const ink = ctx.getImageData(0, 0, size, size).data;
    for (let k = 0; k < size * size; k += 1) data[k * 4 + 2] = ink[k * 4 + 3];
  }
  for (let k = 0; k < size * size; k += 1) {
    data[k * 4] = 128;
    data[k * 4 + 1] = 128;
    data[k * 4 + 3] = 255;
  }
  return finish(data, size);
}

/** Phones draw the ends smaller: a lid is never more than a few hundred of their pixels wide. */
let mapSize = 512;
export function setHandheldEnds() {
  mapSize = 384;
}

const maps: { lid?: THREE.Texture; base?: THREE.Texture } = {};
const endMap = (end: 'lid' | 'base') => (maps[end] ??= end === 'lid' ? drawLid(mapSize) : drawBase(mapSize));

/** Lays an end's picture on its material, and lets the material follow the moving studio (liveLight.followStudio). */
export function pressEnd(material: THREE.Material, end: 'lid' | 'base') {
  material.customProgramCacheKey = () => 'gz-can-end';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uStudioTurn: studioTurn,
      uEndMap: { value: endMap(end) },
      // the lid's panel is very slightly crowned: dead flat metal mirrors one lamp, and flipped from black to white
      uEndCrown: { value: end === 'lid' ? 0.18 : 0 },
      // the base is seen from below: its picture's top is towards +z, where the lid's is towards -z
      uEndScale: { value: end === 'lid' ? new THREE.Vector2(1 / LID_SPAN, 1 / LID_SPAN) : new THREE.Vector2(1 / BASE_SPAN, -1 / BASE_SPAN) },
    });
    turnedMarks(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vEndPos;\nvarying vec3 vEndX;\nvarying vec3 vEndZ;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vEndPos = position.xz;
        mat3 endTurn = mat3( 1.0 );
        #ifdef USE_INSTANCING
          endTurn = mat3( instanceMatrix );
        #endif
        vEndX = normalize( normalMatrix * endTurn[ 0 ] );
        vEndZ = normalize( normalMatrix * endTurn[ 2 ] );`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D uEndMap;\nuniform vec2 uEndScale;\nuniform float uEndCrown;\nvarying vec2 vEndPos;\nvarying vec3 vEndX;\nvarying vec3 vEndZ;\nvec3 gzEnd;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        gzEnd = texture2D( uEndMap, vEndPos * uEndScale + 0.5 ).rgb;
        diffuseColor.rgb *= 1.0 - gzEnd.b;
        totalEmissiveRadiance *= 1.0 - gzEnd.b;`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_ANISOTROPY
          // only the rolled rim is turned metal, which draws a lamp out round it into a bright edge; the panel is plain sheet
          float endRim = smoothstep( 0.66, 0.71, length( vEndPos ) );
          material.anisotropy *= endRim;
          material.anisotropyT = mix( vEndX, material.anisotropyT, endRim );
          material.anisotropyB = mix( vEndZ, material.anisotropyB, endRim );
          material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
        #endif`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 endSlope = ( gzEnd.rg - 0.50196 ) * 2.008 - uEndCrown * vEndPos * ( 1.0 - smoothstep( 0.5, 0.64, length( vEndPos ) ) );
        normal = normalize( normal - vEndX * endSlope.x - vEndZ * endSlope.y );
        // a pixel on the very edge can face away from the camera and catch the back light: white specks along the rim
        vec3 endView = normalize( vViewPosition );
        normal = normalize( normal + endView * max( 0.0, 0.16 - dot( normal, endView ) ) );`
      );
  };
}
