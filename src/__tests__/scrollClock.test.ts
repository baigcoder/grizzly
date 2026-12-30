import { afterEach, describe, expect, it, vi } from 'vitest';
import { followScroll, glideCurve, notifyScroll, runScrollStep, setScrollStep } from '../hooks/scrollClock';

afterEach(() => setScrollStep(null));

describe('scroll clock', () => {
  it('moves the page once per frame, whoever asks first', () => {
    const step = vi.fn();
    setScrollStep(step);
    runScrollStep(16);
    runScrollStep(16);
    runScrollStep(33);
    expect(step.mock.calls).toEqual([[16], [33]]);
  });

  it('tells followers until they leave', () => {
    const follower = vi.fn();
    const leave = followScroll(follower);
    notifyScroll(120);
    notifyScroll(120);
    leave();
    notifyScroll(240);
    expect(follower.mock.calls).toEqual([[120]]);
  });
});

describe('glide curve', () => {
  it('is the reference cubic ease-out at full launch', () => {
    const curve = glideCurve(3);
    for (const t of [0, 0.2, 0.5, 0.8, 1]) expect(curve(t)).toBeCloseTo(1 - (1 - t) ** 3, 10);
  });

  it('never overshoots or turns back, at any launch', () => {
    for (const launch of [-1, 0, 1, 2, 3, 9]) {
      const curve = glideCurve(launch);
      let before = 0;
      for (let t = 0; t <= 1.0001; t += 0.02) {
        const value = curve(Math.min(1, t));
        expect(value).toBeGreaterThanOrEqual(before - 1e-9);
        expect(value).toBeLessThanOrEqual(1 + 1e-9);
        before = value;
      }
      expect(curve(1)).toBe(1);
    }
  });
});
