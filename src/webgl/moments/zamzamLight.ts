import type { SceneManager } from '../sceneManager';
import type { SceneMoment } from './types';

const CHAPTER = 5;
const smooth = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * Zamzam: a quiet chapter for a sacred water. Nothing is acted out: no water, no effects. The flavor's colour steps back
 * to a dark, still studio, a soft warm light rests on the can, and the name in Arabic stands in gold with one line of
 * text (BenefitsSection, home.css).
 */
export class ZamzamLight implements SceneMoment {
  update(_seconds: number, scene: SceneManager) {
    const p = scene.sectionPosition;
    const present = smooth(p, CHAPTER - 0.75, CHAPTER - 0.15) * (1 - smooth(p, CHAPTER + 0.25, CHAPTER + 0.85));
    scene.zamzamLight = present;
    scene.data.field *= 1 - 0.85 * present;
    scene.data.glow *= 1 - 0.7 * present;
  }

  leave(scene: SceneManager) {
    scene.zamzamLight = 0;
  }

  dispose() {}
}
