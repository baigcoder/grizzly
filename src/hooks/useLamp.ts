import { useEffect, type RefObject } from 'react';
import { prefersReducedMotion } from './useSmoothScroll';

/**
 * The studio lamp for the can pictures on the plain pages: it follows the pointer on a damped spring, as the real light
 * does over the 3D cans, and writes its place (-1 left … 1 right) as `--lamp` on `ref`. The LitCan pictures inside read
 * it. On touch screens the light passes as the page scrolls instead (CSS, see .lit-can), so nothing runs here.
 */
export function useLamp(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    if (prefersReducedMotion() || !window.matchMedia('(pointer: fine)').matches) return;
    let target = 0;
    let value = 0;
    let speed = 0;
    let frame = 0;
    let last = 0;
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.04);
      last = now;
      speed += ((target - value) * 30 - speed * 11) * dt;
      value += speed * dt;
      ref.current?.style.setProperty('--lamp', value.toFixed(3));
      frame = Math.abs(target - value) + Math.abs(speed) > 0.003 ? requestAnimationFrame(step) : 0;
    };
    const onMove = (event: PointerEvent) => {
      target = (event.clientX / window.innerWidth) * 2 - 1;
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, [ref]);
}
