#!/usr/bin/env node
/**
 * Draws the two photo studios the cans reflect (src/webgl/studioEnv.ts) once, here, and stores them ready-made in
 * public/textures/grizzly/studio.bin, so a phone downloads a small file instead of working them out on every visit.
 * Run it again (and bump ART_VERSION) whenever the lights in studioEnv.ts change:  node scripts/build-studio.mjs
 *
 * File: gzip of, for each studio (label, then metal), its red, green and blue planes. A value is a 16-bit float without
 * its last three bits (finer than a screen can show); green and blue are stored as the difference from the plane before;
 * each value as the difference from what its left, upper and upper-left neighbours predict, zigzag coded, all low bytes
 * then all high bytes. readStudioFile (studioEnv.ts) undoes it.
 */
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CUBE = 128;
const out = resolve(root, 'public/textures/grizzly/studio.bin');

const { outputFiles } = await build({
  stdin: {
    contents: `
      import * as THREE from 'three';
      import { drawStudioEnvironments } from './src/webgl/studioEnv.ts';
      window.bake = (cube) => {
        const renderer = new THREE.WebGLRenderer();
        const made = drawStudioEnvironments(renderer, cube);
        return ['studio', 'metal'].map((name) => {
          const { width, height } = made[name];
          const pixels = new Uint16Array(width * height * 4);
          renderer.readRenderTargetPixels(made[name], 0, 0, width, height, pixels);
          return { width, height, pixels: Array.from(pixels) };
        });
      };`,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'iife',
});

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.addScriptTag({ content: outputFiles[0].text });
const studios = await page.evaluate((cube) => window.bake(cube), CUBE);
await browser.close();

const planes = [];
for (const { width, height, pixels } of studios) {
  const count = width * height;
  let before = new Uint16Array(count);
  for (let channel = 0; channel < 3; channel += 1) {
    const values = new Uint16Array(count);
    // anything under 0.0005 is black
    for (let i = 0; i < count; i += 1) {
      const value = pixels[i * 4 + channel];
      values[i] = value < 0x1000 ? 0 : Math.min(0x7bff, value + 4) >> 3;
    }
    const steps = values.map((value, i) => value - before[i]);
    const plane = Buffer.alloc(count * 2);
    for (let i = 0; i < count; i += 1) {
      const left = i % width ? steps[i - 1] : 0;
      const up = i >= width ? steps[i - width] : 0;
      const corner = i % width && i >= width ? steps[i - width - 1] : 0;
      const miss = (steps[i] - (left + up - corner)) & 0xffff;
      const code = ((miss << 1) ^ (miss & 0x8000 ? 0xffff : 0)) & 0xffff;
      plane[i] = code & 255;
      plane[count + i] = code >> 8;
    }
    planes.push(plane);
    before = values;
  }
  console.log(`${width} x ${height}`);
}
const file = gzipSync(Buffer.concat(planes), { level: 9 });
await writeFile(out, file);
console.log(`${out}: ${(file.length / 1024).toFixed(0)} KB`);
