/**
 * The picture a phone opens on. The home page's HTML carries a photograph of the first hero can in its studio
 * (seo/staticPage.ts → openingHtml, made by scripts/build-opening.mjs), so the can is there with the first paint while
 * the 3D scene loads behind it. When the scene is ready the picture moves the last pixels onto the live can and fades.
 * CSS shows it on upright phones only; everywhere else the black loader opens the page.
 */
const picture = () => document.getElementById('opening');

/** Is the page standing behind the picture right now? */
export function hasOpening(): boolean {
  const element = typeof document === 'undefined' ? null : picture();
  return !!element && getComputedStyle(element).display !== 'none';
}

export function dropOpening() {
  picture()?.remove();
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Hands over to the live can: `liveBox` is where it stands on screen, or null when there is none to match. */
export function leaveOpening(liveBox: () => Box | null) {
  const element = picture();
  if (!element) return;
  // two frames on, the scene has posed its can for the page's real title and header
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const can = element.querySelector('img');
      const to = liveBox();
      const from = can?.getBoundingClientRect();
      if (can && from && to && from.width > 0 && Number.isFinite(to.left)) {
        const x = (to.left + to.right - from.left - from.right) / 2;
        const y = (to.top + to.bottom - from.top - from.bottom) / 2;
        can.style.transform = `translate(${x}px, ${y}px) scale(${(to.right - to.left) / from.width}, ${(to.bottom - to.top) / from.height})`;
      }
      element.classList.add('is-leaving');
      window.setTimeout(dropOpening, 800);
    })
  );
}
