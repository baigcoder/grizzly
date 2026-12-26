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

export interface StudioEnvironments {
  /** Reflected by the printed label (and everything without its own map). */
  studio: THREE.WebGLRenderTarget;
  /** Reflected by the bare aluminium ends: the same rig, crisper and with more contrast. */
  metal: THREE.WebGLRenderTarget;
}

/** Builds both rooms with one prefilter. Dispose each target when done; rebuild after a lost WebGL context. */
export function createStudioEnvironments(renderer: THREE.WebGLRenderer): StudioEnvironments {
  const pmrem = new THREE.PMREMGenerator(renderer);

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
