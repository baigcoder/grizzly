// @ts-expect-error the app has no Node types; this test runs in Node
import { readFileSync } from 'node:fs';
// @ts-expect-error (as above)
import { gunzipSync } from 'node:zlib';
import { DataUtils } from 'three';
import { describe, expect, it } from 'vitest';
import { readStudioFile } from '../webgl/studioEnv';

describe('the ready-made studios (public/textures/grizzly/studio.bin)', () => {
  it('unpacks to two lit rooms with only sane values', () => {
    const rooms = readStudioFile(gunzipSync(readFileSync('public/textures/grizzly/studio.bin')));
    expect(rooms).toHaveLength(2);
    rooms.forEach((pixels) => {
      expect(pixels.length).toBe(384 * 512 * 4);
      let brightest = 0;
      let sane = true;
      for (let i = 0; i < pixels.length; i += 1) {
        const value = DataUtils.fromHalfFloat(pixels[i]);
        if (!(value >= 0 && value < 40)) sane = false;
        if (i % 4 !== 3) brightest = Math.max(brightest, value);
      }
      expect(sane).toBe(true);
      expect(brightest).toBeGreaterThan(2);
    });
  });

  it('refuses a file of the wrong size', () => {
    expect(() => readStudioFile(new Uint8Array(12))).toThrow();
  });
});
