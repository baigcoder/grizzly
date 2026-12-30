import { getProductThumbUrl } from '../data/products';
import { prefersReducedMotion } from '../hooks/useSmoothScroll';

/** The can picture the page is already showing for a flavor, whichever file the browser took. */
export function shownShot(slug: string) {
  const shown = Array.from(document.querySelectorAll<HTMLImageElement>('.can-shot img')).find((image) => image.currentSrc.includes(`/thumbs/${slug}`));
  return shown?.currentSrc ?? getProductThumbUrl({ slug });
}

/**
 * A small can arcs from one element to another (the Add button to the header bag, a flavor into a pack slot).
 * `endScale` is the can's size on arrival; `fade` lets it vanish into the target. Skipped under reduced motion.
 */
export function flyBetween(imageUrl: string, from: HTMLElement, to: HTMLElement, options: { duration?: number; endScale?: number; fade?: boolean; lift?: number } = {}) {
  if (prefersReducedMotion()) return;
  const { duration = 800, endScale = 0.25, fade = true, lift = 120 } = options;
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  const can = document.createElement('img');
  can.src = imageUrl;
  can.alt = '';
  can.className = 'fly-can';
  can.style.left = `${start.left + start.width / 2}px`;
  can.style.top = `${start.top + start.height / 2}px`;
  document.body.appendChild(can);
  const dx = end.left + end.width / 2 - (start.left + start.width / 2);
  const dy = end.top + end.height / 2 - (start.top + start.height / 2);
  const animation = can.animate(
    [
      { transform: 'translate(-50%, -50%) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx * 0.55}px), calc(-50% + ${dy * 0.35 - lift}px)) scale(${(1 + endScale) / 2 + 0.15}) rotate(-20deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${endScale}) rotate(-35deg)`, opacity: fade ? 0.2 : 1 },
    ],
    { duration, easing: 'cubic-bezier(0.5, 0, 0.3, 1)' }
  );
  animation.onfinish = () => can.remove();
  animation.oncancel = () => can.remove();
}

const FLIGHT_MS = 620;
const CARD_MS = 2200;
let card: HTMLElement | null = null;
let cardTimer = 0;

/** The bag takes the hit: the icon jumps and the count swells for a moment. */
function popBag(bag: HTMLElement) {
  if (prefersReducedMotion()) return;
  const timing = { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
  bag.querySelector('.bag-toggle__icon')?.animate([{ transform: 'none' }, { transform: 'translateY(2px) scale(1.4)', offset: 0.25 }, { transform: 'none' }], timing);
  bag.querySelector('.bag-toggle__count')?.animate([{ transform: 'none' }, { transform: 'scale(1.5)', offset: 0.25 }, { transform: 'none' }], timing);
}

/** A small card under the header bag says what went in. Only for the eye: the header announces the new count. */
function showAdded(bag: HTMLElement, imageUrl: string, detail: string, accent: string) {
  card?.remove();
  window.clearTimeout(cardTimer);
  const box = bag.getBoundingClientRect();
  const next = document.createElement('div');
  next.className = 'added-card';
  next.dataset.accent = accent;
  next.setAttribute('aria-hidden', 'true');
  next.style.top = `${box.bottom + 8}px`;
  // the bag is on the left in Urdu, so the card hangs from that side
  if (document.documentElement.dir === 'rtl') next.style.left = `${Math.max(12, box.left)}px`;
  else next.style.right = `${Math.max(12, document.documentElement.clientWidth - box.right)}px`;
  const can = document.createElement('img');
  can.src = imageUrl;
  can.alt = '';
  const title = document.createElement('strong');
  title.textContent = 'Added to bag';
  const line = document.createElement('span');
  line.textContent = detail;
  const text = document.createElement('div');
  text.append(title, line);
  next.append(can, text);
  document.body.appendChild(next);
  card = next;
  cardTimer = window.setTimeout(() => {
    next.classList.add('is-leaving');
    cardTimer = window.setTimeout(() => next.remove(), 250);
  }, CARD_MS);
}

/**
 * The feedback for every Add button that leaves the page open: a can jumps out of the tapped button and curves into the
 * header bag, the bag pops as it lands, and a card names what was added. Under reduced motion only the card shows.
 * Transform and opacity only, so it stays off the main thread while the 3D scene draws.
 */
export function flyToBag(imageUrl: string, from: HTMLElement, detail: string) {
  const bag = document.querySelector<HTMLElement>('.bag-toggle');
  if (!bag) return;
  const accent = from.closest<HTMLElement>('[data-accent]')?.dataset.accent ?? '';
  const land = () => {
    popBag(bag);
    showAdded(bag, imageUrl, detail, accent);
  };
  if (prefersReducedMotion()) {
    land();
    return;
  }
  const start = from.getBoundingClientRect();
  const end = (bag.querySelector('.bag-toggle__icon') ?? bag).getBoundingClientRect();
  const x = start.left + start.width / 2;
  const y = start.top + start.height / 2;
  const dx = end.left + end.width / 2 - x;
  const dy = end.top + end.height / 2 - y;
  const can = document.createElement('img');
  can.src = imageUrl;
  can.alt = '';
  can.className = 'fly-can';
  can.dataset.accent = accent;
  can.style.left = `${x}px`;
  can.style.top = `${y}px`;
  document.body.appendChild(can);
  // up out of the button first, then across: a curve through (dx * 0.1, dy * 0.85)
  const frames = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const p = t * t * (3 - 2 * t);
    const px = 2 * p * (1 - p) * dx * 0.1 + p * p * dx;
    const py = 2 * p * (1 - p) * dy * 0.85 + p * p * dy;
    const scale = t < 0.25 ? 0.5 + 2.8 * t : 1.2 - (t - 0.25) * 1.25;
    return { transform: `translate(calc(-50% + ${px}px), calc(-50% + ${py}px)) scale(${scale}) rotate(${-10 + p * 34}deg)`, opacity: t > 0.95 ? 0 : 1 };
  });
  const flight = can.animate(frames, { duration: FLIGHT_MS });
  flight.onfinish = () => {
    can.remove();
    land();
  };
  flight.oncancel = () => can.remove();
}
