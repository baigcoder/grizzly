import type { SceneManager } from '../sceneManager';
import type { SceneMoment } from './types';
import { audioManager } from '../../audio/audioManager';

/**
 * The roar: once per visit, on the first scroll, the bear growls as the can dives toward the viewer. Sound only, and
 * only for visitors who have turned sound on (audioManager). The bear itself is on the can.
 *
 * (It used to fade a cut-out of the bear in behind the can and shake the camera; over the moving can it read as broken
 * shards of picture, and its texture loaded in the middle of the first scroll.)
 */
const SESSION_KEY = 'grizzly_roar_v1';

export class RoarMoment implements SceneMoment {
  private fired = false;

  constructor(private readonly host: SceneManager) {
    try {
      this.fired = window.sessionStorage.getItem(SESSION_KEY) === '1';
    } catch {
      this.fired = false;
    }
  }

  trigger() {
    if (this.fired || this.host.reducedMotion) return;
    this.fired = true;
    audioManager.play('growl');
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // the growl may repeat on the next page load if storage is blocked; harmless
    }
  }

  update() {}

  dispose() {}
}
