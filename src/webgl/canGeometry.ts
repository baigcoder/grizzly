import * as THREE from 'three';

/**
 * Grizzly 250 ml slim can, modelled from profile curves (no external model file).
 *
 * Painted wall: one continuous surface from the heel to the neck. The label covers the straight part (radius 0.795,
 * height 3.88, u around with 0.5 facing +Z, v up), the layout the label textures were built for. Above and below it v
 * runs past 0 and 1, where the texture repeats its edge row, so the label's own colour carries on round the curves.
 * Ends: the rolled rim, countersunk lid and stay-on tab at the top; the stand ring and recessed dome at the bottom.
 */
import { CAN } from './canDimensions';
export { CAN };

/**
 * How finely the can is modelled. A phone shows a can a few hundred pixels wide: with 72 sides its outline is still
 * within a third of a pixel of a true circle, and a can costs a fifth of the triangles (the finale row draws many).
 */
let detail = { radial: 128, heel: 10, neck: 18, profile: 3, tab: 18 };
let handheld = false;
/** Phones and tablets: call before the first can is built. */
export function setHandheldDetail() {
  if (cachedParts) return;
  handheld = true;
  detail = { radial: 72, heel: 6, neck: 9, profile: 2, tab: 8 };
}
export const isHandheldDetail = () => handheld;
const SHELL_HALF = CAN.shellHeight / 2;

/** The painted neck: how far it rises above the label, and the radius it closes in to under the rim. */
const NECK = { height: 0.165, radius: 0.722 };
/** The painted heel: how far it drops below the label, and the radius where the bare stand ring begins. */
const HEEL = { depth: 0.075, radius: 0.735 };

/**
 * The bare ends, as (radius, y) pairs relative to the label's edge, ordered so lathe normals face outward.
 * Top: out from under the neck into the rolled double-seam rim, over it and down the chuck wall into the countersink
 * groove, then the lid panel with one raised expansion bead.
 */
const TOP_PROFILE: Array<[number, number]> = [
  [0.722, 0.165], [0.725, 0.175], [0.735, 0.182], [0.748, 0.188], [0.755, 0.198],
  [0.756, 0.212], [0.755, 0.226], [0.75, 0.238], [0.741, 0.246], [0.731, 0.248], [0.721, 0.244], [0.714, 0.235],
  [0.709, 0.22], [0.704, 0.203], [0.699, 0.188], [0.691, 0.178], [0.682, 0.175], [0.674, 0.178], [0.667, 0.185],
  [0.657, 0.19], [0.62, 0.192], [0.55, 0.193], [0.52, 0.196], [0.505, 0.201], [0.49, 0.196], [0.46, 0.193],
  [0.3, 0.194], [0.15, 0.196], [0.0, 0.197],
];
/** Bottom, centre outward: the dome pushed up into the can, its wall, the rounded ring the can stands on, the heel. */
const BOTTOM_PROFILE: Array<[number, number]> = [
  [0.0, 0.05], [0.15, 0.044], [0.28, 0.027], [0.38, 0.0], [0.45, -0.034], [0.495, -0.07], [0.52, -0.102],
  [0.535, -0.13], [0.55, -0.15], [0.567, -0.162], [0.585, -0.166], [0.602, -0.163], [0.617, -0.154],
  [0.634, -0.141], [0.66, -0.122], [0.695, -0.099], [0.735, -0.075],
];

/** A soft dark pocket at (r0, y0) in the authored profile: 1 at its centre, 0 beyond `width`. */
const pocket = (r: number, y: number, r0: number, y0: number, width: number) =>
  Math.exp(-(((r - r0) ** 2 + (y - y0) ** 2) / (width * width)));

/** Baked ambient occlusion for the lid: dark in the countersink groove and where the rim meets the neck. */
const topOcclusion = (r: number, y: number) => 1 - 0.55 * pocket(r, y, 0.682, 0.176, 0.022) - 0.5 * pocket(r, y, 0.724, 0.17, 0.012);

/** The same for the base: the crease between dome and stand ring, and a dome that darkens as it recedes. */
const bottomOcclusion = (r: number, y: number) => 1 - 0.45 * pocket(r, y, 0.535, -0.12, 0.03) - 0.35 * Math.max(0, 1 - r / 0.5);

/** The painted wall, heel to neck, with the label's UVs (see the note at the top). */
function createWallGeometry(): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const heelSteps = detail.heel;
  for (let i = 0; i <= heelSteps; i += 1) {
    // a quadratic curve from the stand ring out to the wall, arriving vertical
    const t = i / heelSteps;
    const s = 1 - t;
    points.push(
      new THREE.Vector2(
        s * s * HEEL.radius + (2 * s * t + t * t) * CAN.radius,
        -SHELL_HALF - (s * s * HEEL.depth + 2 * s * t * HEEL.depth * 0.6)
      )
    );
  }
  // (two rows close to each end of the straight wall keep its shading flat right up to the curves)
  for (const v of [0.01, 0.99, 1]) points.push(new THREE.Vector2(CAN.radius, (v - 0.5) * CAN.shellHeight));
  const neckSteps = detail.neck;
  for (let i = 1; i <= neckSteps; i += 1) {
    const t = i / neckSteps;
    points.push(new THREE.Vector2(CAN.radius - (CAN.radius - NECK.radius) * (0.5 - 0.5 * Math.cos(Math.PI * t)), SHELL_HALF + NECK.height * t));
  }
  // phiStart = -π puts u = 0.5 at +Z, facing the camera at rotation 0
  const geometry = new THREE.LatheGeometry(points, detail.radial, -Math.PI, Math.PI * 2);
  const { position, uv } = geometry.attributes;
  for (let k = 0; k < position.count; k += 1) uv.setY(k, position.getY(k) / CAN.shellHeight + 0.5);
  return geometry;
}

/**
 * Lathes a profile into a surface of revolution, with baked occlusion in the vertex colours. Real can ends are
 * darkest in their creases: without it the lid and base read as smooth, evenly lit, painted shapes.
 */
function latheFromProfile(
  profile: Array<[number, number]>,
  offsetY: number,
  occlusion: (r: number, y: number) => number
): THREE.LatheGeometry {
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y + offsetY)));
  // the control points are dense where the profile turns sharply, so a few samples between each keep it crisp
  const points = curve.getPoints(Math.round(profile.length * detail.profile));
  const geometry = new THREE.LatheGeometry(points, detail.radial);
  // lathe vertices run round the can (outer) and along the profile (inner)
  const colours = new Float32Array(geometry.attributes.position.count * 3);
  for (let k = 0; k < geometry.attributes.position.count; k += 1) {
    const point = points[k % points.length];
    const ao = Math.max(0.3, occlusion(point.x, point.y - offsetY));
    colours.set([ao, ao, ao], k * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/** Stay-on tab: a rounded lever with a finger hole, extruded 0.02 thick, lying along +Z. */
function createTabGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const w = 0.17;
  const front = 0.38;
  const back = -0.14;
  shape.moveTo(-w * 0.55, back);
  shape.quadraticCurveTo(-w, back, -w, back + 0.1);
  shape.lineTo(-w, front - 0.2);
  shape.quadraticCurveTo(-w, front, 0, front);
  shape.quadraticCurveTo(w, front, w, front - 0.2);
  shape.lineTo(w, back + 0.1);
  shape.quadraticCurveTo(w, back, w * 0.55, back);
  shape.lineTo(-w * 0.55, back);
  const hole = new THREE.Path();
  hole.absellipse(0, front - 0.17, 0.095, 0.11, 0, Math.PI * 2, false, 0);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: detail.tab });
  // Extrude builds in XY: lay it flat on the lid (XZ plane), thickness along +Y.
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/** Bean-shaped drinking opening, revealed when the tab is pulled. */
function createOpeningGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, 0.17, 0.27, 0, Math.PI * 2, false, 0);
  const geometry = new THREE.ShapeGeometry(shape, 28);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

export interface CanGeometryParts {
  shell: THREE.BufferGeometry;
  top: THREE.BufferGeometry;
  bottom: THREE.BufferGeometry;
  tab: THREE.BufferGeometry;
  opening: THREE.BufferGeometry;
}

let cachedParts: CanGeometryParts | null = null;

/** One geometry set shared by every can instance. Disposed with disposeCanGeometry(). */
export function getCanGeometry(): CanGeometryParts {
  if (cachedParts) return cachedParts;
  cachedParts = {
    shell: createWallGeometry(),
    top: latheFromProfile(TOP_PROFILE, SHELL_HALF, topOcclusion),
    bottom: latheFromProfile(BOTTOM_PROFILE, -SHELL_HALF, bottomOcclusion),
    tab: createTabGeometry(),
    opening: createOpeningGeometry(),
  };
  return cachedParts;
}

export function disposeCanGeometry() {
  if (!cachedParts) return;
  Object.values(cachedParts).forEach((geometry) => geometry.dispose());
  cachedParts = null;
}

/** World Y of the lid panel (where the tab sits) relative to the can origin. */
export const LID_Y = SHELL_HALF + 0.195;
/** Rivet position on the lid panel: the tab pivots about this point. */
export const TAB_PIVOT = new THREE.Vector3(0, LID_Y + 0.012, 0.02);
