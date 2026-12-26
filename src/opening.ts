/**
 * The loader a phone opens on. The home page's HTML carries it (seo/staticPage.ts → openingHtml, styled in loader.css),
 * so the brand mark is there with the first paint and fills by transforms the browser moves on its own, however busy the
 * page is building the 3D scene. CSS shows it on upright phones only; every wider screen gets the loader React draws.
 */
const opening = () => document.getElementById('opening');

/** Is the page standing behind the prepainted loader right now? */
export function hasOpening(): boolean {
  const element = typeof document === 'undefined' ? null : opening();
  return !!element && getComputedStyle(element).display !== 'none';
}

export function dropOpening() {
  opening()?.remove();
}

/** The scene is ready: the mark fills to the top from wherever it has got to. */
export function fillOpening() {
  opening()
    ?.querySelectorAll<HTMLElement>('.loader__mark-window, .loader__mark-fill')
    .forEach((part) => {
      const from = getComputedStyle(part).transform;
      part.style.animation = 'none';
      part.animate([{ transform: from }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' });
    });
}

/** The loader dissolves onto the live hero. */
export function leaveOpening() {
  const element = opening();
  if (!element) return;
  element.classList.add('is-leaving');
  window.setTimeout(dropOpening, 700);
}
