/** How far a finger travels (CSS px) before a gesture is read as sideways or up and down. */
const DECIDE_AT = 8;
/** A thumb swipes in an arc: only a gesture clearly wider than it is tall counts as sideways. */
const SIDEWAYS_RATIO = 1.8;

/**
 * One rule for every touch gesture, so the page and the 3D scene never read the same swipe differently: null while it is
 * too short to tell, then 'x' or 'y'. The caller keeps the first answer until the finger lifts.
 */
export function swipeAxis(dx: number, dy: number): 'x' | 'y' | null {
  const across = Math.abs(dx);
  const along = Math.abs(dy);
  if (Math.max(across, along) < DECIDE_AT) return null;
  return across > along * SIDEWAYS_RATIO ? 'x' : 'y';
}
