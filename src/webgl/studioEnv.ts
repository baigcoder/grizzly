import * as THREE from 'three';
import { SCENE_COLOR } from './palette';

/**
 * What the cans reflect: two small photo studios built in code (no HDRI file to download) and prefiltered once.
 *
 * Metal reads as metal because of the dark between the lights, and light reads as real when it falls off at the edge
 * of its softbox. So the rooms are black, and every light is a feathered panel: full in the middle, fading to nothing
 * at its border. (Plain white rectangles drew hard-edged bars on the label and a flat white band on the rims.)
 */
type Vec3 = [number, number, number];

const PANEL_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uRadiance;
  uniform vec2 uFeather;
  void main() {
    vec2 edge = min(vUv, 1.0 - vUv);
    vec2 fade = smoothstep(vec2(0.0), uFeather, edge);
    gl_FragColor = vec4(uRadiance * fade.x * fade.y, 1.0);
  }
`;

class Room {
  readonly scene = new THREE.Scene();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(background: number) {
    this.scene.background = new THREE.Color(background);
  }

  /** A softbox facing the can. `feather` is the share of its width and height that fades out (0.5 = all of it). */
  light(width: number, height: number, radiance: number, position: Vec3, feather: [number, number] = [0.35, 0.35], colour: number = SCENE_COLOR.white) {
    const geometry = new THREE.PlaneGeometry(width, height);
    const material = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: PANEL_FRAGMENT,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, // overlapping soft edges add up, like light
      depthWrite: false,
      uniforms: {
        uRadiance: { value: new THREE.Color(colour).multiplyScalar(radiance) },
        uFeather: { value: new THREE.Vector2(...feather) },
      },
    });
    const panel = new THREE.Mesh(geometry, material);
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    this.scene.add(panel);
    this.disposables.push(geometry, material);
  }

  dispose() {
    this.disposables.forEach((item) => item.dispose());
  }
}

/** A prefiltered studio: drawn on this device (a render target) or ready-made from the file (see loadStudioFile). */
export interface StudioEnvironment {
  texture: THREE.Texture;
  dispose: () => void;
}

export interface StudioEnvironments {
  /** Reflected by the printed label (and everything without its own map). */
  studio: StudioEnvironment;
  /** Reflected by the bare aluminium ends: the same rig, crisper and with more contrast. */
  metal: StudioEnvironment;
}

/** Size of the ready-made studios: a 128 cube, as scripts/build-studio.mjs writes them. */
const FILE_WIDTH = 384;
const FILE_HEIGHT = 512;
let ready: ReturnType<typeof readStudioFile> | null = null;

/** Undoes scripts/build-studio.mjs (the format is described there): RGBA 16-bit floats, one array per studio. */
export function readStudioFile(bytes: Uint8Array, width = FILE_WIDTH, height = FILE_HEIGHT) {
  const count = width * height;
  if (bytes.length !== count * 12) throw new Error('unexpected studio file size');
  const steps = new Uint16Array(count);
  return [0, 1].map((room) => {
    const pixels = new Uint16Array(count * 4).fill(0x3c00); // 1.0: alpha stays opaque
    for (let channel = 0; channel < 3; channel += 1) {
      const start = (room * 3 + channel) * count * 2;
      for (let i = 0; i < count; i += 1) {
        const code = bytes[start + i] | (bytes[start + count + i] << 8);
        const x = i % width;
        const guess = (x ? steps[i - 1] : 0) + (i >= width ? steps[i - width] : 0) - (x && i >= width ? steps[i - width - 1] : 0);
        steps[i] = guess + ((code >> 1) ^ -(code & 1));
        const before = channel ? pixels[i * 4 + channel - 1] >> 3 : 0;
        pixels[i * 4 + channel] = ((steps[i] + before) & 0xffff) << 3;
      }
    }
    return pixels;
  });
}

/** Phones: fetches the ready-made studios, so building the scene does not have to draw them. Never rejects: without
    the file (or a browser that cannot unzip it) they are drawn as before. */
export async function loadStudioFile(url: string): Promise<void> {
  if (ready || typeof DecompressionStream === 'undefined') return;
  try {
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok || !response.body) return;
    const unzipped = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    ready = readStudioFile(new Uint8Array(unzipped));
  } catch {
    ready = null;
  }
}

function fromFile(pixels: ReturnType<typeof readStudioFile>[number]): StudioEnvironment {
  const texture = new THREE.DataTexture(pixels, FILE_WIDTH, FILE_HEIGHT, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.mapping = THREE.CubeUVReflectionMapping as THREE.Mapping; // (missing from three's own list of mappings)
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, dispose: () => texture.dispose() };
}

/** The two studios: from the file when it has been loaded, else drawn here. Dispose each when done. */
export function createStudioEnvironments(renderer: THREE.WebGLRenderer): StudioEnvironments {
  if (ready) return { studio: fromFile(ready[0]), metal: fromFile(ready[1]) };
  return drawStudioEnvironments(renderer);
}

/** Builds both rooms with one prefilter. Dispose each target when done; rebuild after a lost WebGL context. */
export function drawStudioEnvironments(renderer: THREE.WebGLRenderer, cube = 256) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  if (cube !== 256) {
    // three fixes a scene's reflections at 256; the ready-made file is smaller
    const sized = pmrem as unknown as { _setSize: (size: number) => void };
    const setSize = sized._setSize.bind(pmrem);
    sized._setSize = () => setSize(cube);
  }

  const studio = new Room(SCENE_COLOR.black);
  // a tall box in front, to the left, bright in the middle and gone at its edges: it rolls across the metallic ink as a
  // band with dark either side. (Eight units wide and dimmer, it lit the whole front evenly, which read as satin paint.)
  studio.light(3.4, 14, 5.2, [-4.2, 1, 9.5], [0.5, 0.3], SCENE_COLOR.studioStripLeft);
  // the streak: one narrow, hot strip down the left flank, with black right beside it
  studio.light(1.15, 13, 8.5, [-7.4, 0.5, 2.6], [0.42, 0.2]);
  // a hairline of light on the right edge, so the can never melts into the dark
  studio.light(0.8, 12, 6, [7.2, 0.5, -0.4], [0.45, 0.25], SCENE_COLOR.studioStripRight);
  studio.light(9, 3, 3.4, [0, 7.5, 1.5], [0.4, 0.4], SCENE_COLOR.studioKey); // overhead, for the shoulder and lid
  studio.light(7, 9, 0.3, [6, 0, 11], [0.5, 0.5], SCENE_COLOR.studioFrontFill); // a breath on the shadow side
  // a second, thinner band on the shadow side, so the metal steps light, dark, light, dark round the wall
  studio.light(1.3, 12, 4.2, [6.4, 0.5, 6.2], [0.5, 0.25], SCENE_COLOR.studioStripRight);
  studio.light(20, 20, 0.14, [0, -7, 0], [0.5, 0.5], SCENE_COLOR.studioFloorBounce);

  const metal = new Room(0x030304);
  metal.light(2.2, 12, 5.2, [-6.5, 0.5, 3.6], [0.4, 0.25]);
  metal.light(1.0, 12, 4.2, [6.6, 0.5, 2.0], [0.4, 0.25]);
  metal.light(7, 3, 3.0, [0, 7, 1.8], [0.35, 0.35]);
  metal.light(9, 5, 0.5, [2, 1, 12], [0.5, 0.5]);
  metal.light(16, 16, 0.5, [0, -6, 1], [0.5, 0.5], SCENE_COLOR.studioFloorBounce);
  metal.light(3, 2.4, 3.2, [3.5, 3, -9], [0.4, 0.4]);

  const environments = { studio: pmrem.fromScene(studio.scene, 0.02), metal: pmrem.fromScene(metal.scene, 0.01) };
  studio.dispose();
  metal.dispose();
  pmrem.dispose();
  return environments;
}
