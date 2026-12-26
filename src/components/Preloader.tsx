import React, { useEffect, useRef, useState } from 'react';
import { BRAND } from '../data/brand';
import { BrandMark } from './BrandMark';

interface PreloaderProps {
  isReady: boolean;
  onDone: () => void;
  /** Fires when the loader starts to fade: the moment the scene's intro begins. */
  onLeave?: () => void;
  /** Shortest time the loader stays, so the count reads as a moment rather than a flash. */
  minDurationMs: number;
  /** Phones: the loader on screen is the one painted from the HTML (opening.ts); this one only runs its lifecycle. */
  prepainted?: boolean;
  /** Prepainted only: the scene is ready, so the mark fills to the top while the page settles underneath. */
  onFill?: () => void;
}

/** Prepainted loader: time for the mark to finish filling (opening.ts), steady frames wanted before it leaves, and the longest wait for them. */
const FILL_MS = 520;
const STEADY_FRAMES = 8;
const STEADY_FRAME_MS = 50;
const SETTLE_LIMIT_MS = 2000;

/**
 * As in the reference: a black screen, the brand mark in the centre filling with white from the bottom as
 * progress completes, and a widely spaced percentage below it. On exit the overlay fades and the hero cans rise
 * into the ring. Any key or tap skips the minimum wait.
 *
 * Lifecycle, mirrored on html[data-loader] for tests and styling:
 *   (no attribute) = boot, before this runs  →  loading  →  ready (scene is up, minimum time not yet met)
 *   →  exit (wordmark lifting away)  →  complete (unmounted).  Routes that never get a loader read "none".
 */
export const Preloader: React.FC<PreloaderProps> = ({ isReady, onDone, onLeave, minDurationMs, prepainted = false, onFill }) => {
  const [percent, setPercent] = useState(0);
  const [phase, setPhase] = useState<'loading' | 'leaving' | 'done'>('loading');
  const startedAt = useRef(performance.now());
  const readyRef = useRef(isReady);
  readyRef.current = isReady;
  // Any key press or tap skips the wait (the opening is a moment, never a gate).
  const skipRef = useRef(false);
  useEffect(() => {
    const skip = () => {
      skipRef.current = true;
    };
    window.addEventListener('keydown', skip);
    window.addEventListener('pointerdown', skip);
    return () => {
      window.removeEventListener('keydown', skip);
      window.removeEventListener('pointerdown', skip);
    };
  }, []);

  // Being ready mounts the header, the hero's controls and the scroll engine: a phone froze for 0.2 to 0.3 s on that, in
  // the very frames the hero was being revealed. So all of it happens under the loader, which leaves only once the page
  // draws steadily.
  useEffect(() => {
    if (!prepainted || !isReady) return;
    onFill?.();
    const readyAt = performance.now();
    let frame = 0;
    let last = readyAt;
    let steady = 0;
    const leave = () => {
      setPercent(100);
      setPhase((current) => (current === 'loading' ? 'leaving' : current));
    };
    const tick = (now: number) => {
      steady = now - last < STEADY_FRAME_MS ? steady + 1 : 0;
      last = now;
      const waited = now - readyAt;
      // (the clock starts with the page itself: the mark has been up since the first paint)
      const seen = now > minDurationMs || skipRef.current;
      if (waited > SETTLE_LIMIT_MS || (seen && waited > FILL_MS && steady >= STEADY_FRAMES)) leave();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const hiddenTab = window.setTimeout(leave, SETTLE_LIMIT_MS + 1000); // no animation frames there
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(hiddenTab);
    };
  }, [prepainted, isReady, minDurationMs, onFill]);

  useEffect(() => {
    if (prepainted) return;
    let frame = 0;
    let value = 0;
    const tick = (now: number) => {
      const elapsed = now - startedAt.current;
      const canFinish = readyRef.current && (elapsed > minDurationMs || skipRef.current);
      const target = canFinish ? 100 : Math.min(90, (elapsed / minDurationMs) * 90);
      value += (target - value) * (canFinish ? 0.12 : 0.08);
      const rounded = Math.min(100, Math.round(value + (canFinish && value > 99.4 ? 1 : 0)));
      setPercent((previous) => (previous === rounded ? previous : rounded));
      if (rounded >= 100) {
        // (the fallback below may have closed the loader already: never bring it back)
        setPhase((current) => (current === 'loading' ? 'leaving' : current));
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // Background tabs throttle animation frames: never let the loader outlive its job.
    const fallback = window.setInterval(() => {
      if (readyRef.current && performance.now() - startedAt.current > minDurationMs * 2) {
        setPercent(100);
        setPhase((current) => (current === 'loading' ? 'leaving' : current));
      }
    }, 500);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(fallback);
    };
  }, [minDurationMs, prepainted]);

  useEffect(() => {
    if (phase !== 'leaving') return;
    onLeave?.();
    const timer = window.setTimeout(() => {
      setPhase('done');
      onDone();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [phase, onDone, onLeave]);

  // Publish the lifecycle state.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.loader = phase === 'loading' ? (isReady ? 'ready' : 'loading') : phase === 'leaving' ? 'exit' : 'complete';
  }, [phase, isReady]);

  // Tell the page a loader is up so the hero chrome stays hidden until it leaves (behind a prepainted loader, which
  // covers everything, only until the page is ready: the chrome is then in place before the reveal).
  const holdsChrome = phase === 'loading' && !(prepainted && isReady);
  useEffect(() => {
    if (!holdsChrome) return;
    document.documentElement.dataset.loading = 'true';
    return () => {
      delete document.documentElement.dataset.loading;
    };
  }, [holdsChrome]);

  if (phase === 'done') return null;

  // The mark fills by CSS transforms, which the browser moves without this page's thread: it keeps rising smoothly while
  // the 3D scene is being built. Past 90 only once everything is ready.
  const filling = percent > 90 ? 'is-full' : percent > 0 ? 'is-filling' : '';
  return (
    <div
      className={`loader ${filling} ${prepainted ? 'is-prepainted' : ''} ${phase === 'leaving' ? 'is-leaving' : ''}`}
      role="progressbar"
      aria-label={`Loading ${BRAND.name}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <div className="loader__stage" aria-hidden="true">
        <span className="loader__mark">
          <BrandMark className="loader__mark-base" />
          <span className="loader__mark-window">
            <BrandMark className="loader__mark-fill" />
          </span>
        </span>
        <span className="loader__percent">{percent}%</span>
      </div>
    </div>
  );
};
