/**
 * One clock for the page and the 3D scene. The scroll engine and the scene each run their own animation frame; whichever
 * comes first in a frame moves the page, once, and the other finds it already moved. Without this the scene read the
 * scroll one or two frames late, so mid-swipe the can trailed its own copy by up to a hundred pixels.
 */
let step: ((time: number) => void) | null = null;
let lastTime = -1;
let lastScroll = -1;
const followers = new Set<(scroll: number) => void>();

/** The scroll engine's frame (null when it stops). */
export function setScrollStep(next: ((time: number) => void) | null) {
  step = next;
  lastTime = -1;
  lastScroll = -1;
}

/** While the scroll engine runs it reports every move, native ones too, so the browser's own scroll event is redundant. */
export const hasScrollEngine = () => step !== null;

/** Moves the page for this animation frame, unless that has been done. `time` is the frame's own timestamp. */
export function runScrollStep(time: number) {
  if (!step || time === lastTime) return;
  lastTime = time;
  step(time);
}

/**
 * Called in the same frame as every move the scroll engine makes, with the page's new position: reading it back from the
 * browser there costs an extra style pass per frame. Returns the unsubscribe.
 */
export function followScroll(follower: (scroll: number) => void) {
  followers.add(follower);
  lastScroll = -1;
  return () => {
    followers.delete(follower);
  };
}

export function notifyScroll(scroll: number) {
  if (scroll === lastScroll) return;
  lastScroll = scroll;
  followers.forEach((follower) => follower(scroll));
}

/**
 * The glide's curve, 0 to 1, always arriving at rest. `launch` is its starting speed: 3 is the reference's cubic
 * ease-out exactly; lower starts softer, so a slow drag passes into the glide without a jerk.
 */
export function glideCurve(launch: number) {
  const slope = Math.max(0, Math.min(3, launch));
  return (t: number) => slope * t * (1 - t) ** 2 + t * t * (3 - 2 * t);
}
