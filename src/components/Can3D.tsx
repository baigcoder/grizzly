import React, { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../hooks/useSmoothScroll';
import { versioned } from '../data/assetVersion';

/** Asked once per visit: each test opens a graphics context, which costs a slow phone a visible hitch. */
let webGL: boolean | null = null;
const hasWebGL = () => {
  if (webGL !== null) return webGL;
  try {
    const canvas = document.createElement('canvas');
    webGL = !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    webGL = false;
  }
  return webGL;
};

/** The page's own fade finishes first; then the 3D can is built when the browser has a moment. */
const whenQuiet = () =>
  new Promise<void>((resolve) => {
    window.setTimeout(() => {
      if ('requestIdleCallback' in window) window.requestIdleCallback(() => resolve(), { timeout: 500 });
      else resolve();
    }, 450);
  });

/**
 * A real 3D can (webgl/canViewer.ts) for a Limited editions panel. The 3D code and the can's label maps load only
 * when the panel nears the screen; it renders only while on screen. Until the first frame (and without WebGL) the
 * product render shows instead. Drag turns the can; vertical touch scrolling still scrolls the page.
 */
export const Can3D: React.FC<{ slug: string; fallbackSrc: string; className?: string }> = ({ slug, fallbackSrc, className = '' }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let viewer: import('../webgl/canViewer').CanViewer | null = null;
    let cancelled = false;
    let requested = false;
    let visible = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !requested && !cancelled) {
          requested = true;
          void Promise.all([import('../webgl/canViewer'), whenQuiet()]).then(([{ CanViewer }]) => {
            if (cancelled || !hasWebGL()) return;
            viewer = new CanViewer(host, prefersReducedMotion());
            viewer.onReady = () => setReady(true);
            const base = `/textures/grizzly/limited/${slug}`;
            viewer
              .load({ albedo: versioned(`${base}.webp`), surface: versioned(`${base}-surface.webp`), normal: versioned(`${base}-normal.webp`) }, slug)
              .then(() => viewer?.setActive(visible))
              .catch(() => {
                // keep the product render
              });
          });
        } else {
          viewer?.setActive(visible);
        }
      },
      { rootMargin: '200px 0px' }
    );
    observer.observe(host);
    return () => {
      cancelled = true;
      observer.disconnect();
      viewer?.dispose();
    };
  }, [slug]);

  return (
    <div ref={hostRef} className={`can3d ${ready ? 'is-ready' : ''} ${className}`}>
      <img className="can3d__fallback" src={fallbackSrc} alt="" width={187} height={491} loading="lazy" decoding="async" />
    </div>
  );
};
