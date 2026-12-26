#!/usr/bin/env node
/**
 * Can pictures for the shop, the bag, the menu, related flavors and the fly-to-bag animation, from the transparent PNG
 * sources in assets_label-art/thumbs, which are renders of the 3D can (scripts/thumb-studio.ts), at 3x.
 *   <slug>.avif      374 px, 2x of the 187 × 491 card frame. About 28% smaller than the WebP and closer to the render.
 *   <slug>-sm.avif   187 px, for the bag, rows of small cans and 1x screens
 *   <slug>.webp      374 px, for browsers without AVIF
 * components/CanShot.tsx lets the browser choose.
 *   node scripts/build-thumbs.mjs
 */
import sharp from 'sharp';
import { mkdir, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'assets_label-art/thumbs');
const out = resolve(root, 'public/products/thumbs');
await mkdir(out, { recursive: true });
for (const file of (await readdir(src)).filter((name) => name.endsWith('.png'))) {
  const slug = file.replace(/\.png$/, '');
  const at = (width) => sharp(resolve(src, file)).resize({ width });
  const sizes = [
    await at(374).avif({ quality: 56, effort: 6 }).toFile(resolve(out, `${slug}.avif`)),
    await at(187).avif({ quality: 63, effort: 6 }).toFile(resolve(out, `${slug}-sm.avif`)),
    await at(374).webp({ quality: 78, alphaQuality: 85, effort: 6 }).toFile(resolve(out, `${slug}.webp`)),
  ];
  console.log(`${slug}: ${sizes.map((info) => `${(info.size / 1024).toFixed(1)} KB`).join(', ')}`);
}
