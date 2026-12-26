#!/usr/bin/env node
/**
 * Photographs the first hero can, as the live 3D scene poses it on a phone, for the picture a phone opens on
 * (src/opening.ts). Run it again (and bump ART_VERSION) after the can, its label, the lights or the hero pose change:
 *   npm run build, npm run preview, then  node scripts/build-opening.mjs [http://localhost:4173/]
 * Writes public/brand/opening/can.webp (the can alone, cut to its own edges) and src/data/openingBackdrop.json (the
 * studio behind it: a couple of kilobytes, inlined into the page).
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] ?? 'http://localhost:4173/';
const RATIO = 2;

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: RATIO, hasTouch: true, isMobile: true });
await context.addInitScript(() => localStorage.setItem('grizzly_notice_v1', '1'));
const page = await context.newPage();
await page.goto(url);
await page.waitForFunction(() => document.documentElement.dataset.loader === 'complete', null, { timeout: 40_000 });
await page.evaluate(() => window.__GRIZZLY_SCENE__.labels.ensureAlbedo(0, 2));
await page.waitForTimeout(5500); // the entrance is over and the sharp label is on
const shot = await page.evaluate((ratio) => {
  const scene = window.__GRIZZLY_SCENE__;
  scene.setPixelRatio(ratio);
  scene.canIdlePhase.fill(0);
  scene.timeOverride = 1; // the still point of the can's breathing
  scene.animate(performance.now());
  scene.isRunning = false;
  const box = scene.heroCanBox();
  const { renderer, cans, stage } = scene;
  const draw = () => {
    renderer.render(scene.scene, scene.camera);
    return renderer.domElement.toDataURL('image/png').split(',')[1];
  };
  const featured = scene.featuredCanIndex();
  cans.forEach((can, i) => (can.visible = i === featured));
  stage.background.visible = false;
  stage.foreground.visible = false;
  renderer.setClearColor(0x000000, 1);
  const black = draw();
  renderer.setClearColor(0xffffff, 1);
  const white = draw();
  cans.forEach((can) => (can.visible = false));
  stage.background.visible = true;
  stage.foreground.visible = true;
  return { box, black, white, backdrop: draw() };
}, RATIO);
await browser.close();

const raw = (png) => sharp(Buffer.from(png, 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { data: onBlack, info } = await raw(shot.black);
const { data: onWhite } = await raw(shot.white);
// over black and over white the can is the same and the background is not: the difference is how clear each pixel is
const pixels = Buffer.alloc(info.width * info.height * 4);
for (let i = 0; i < info.width * info.height; i += 1) {
  const alpha = Math.min(255, Math.max(0, 255 - (onWhite[i * 3 + 1] - onBlack[i * 3 + 1])));
  for (let c = 0; c < 3; c += 1) pixels[i * 4 + c] = alpha ? Math.min(255, Math.round((onBlack[i * 3 + c] * 255) / alpha)) : 0;
  pixels[i * 4 + 3] = alpha;
}
const left = Math.round(shot.box.left * RATIO);
const top = Math.round(shot.box.top * RATIO);
const width = Math.round(shot.box.right * RATIO) - left;
const height = Math.round(shot.box.bottom * RATIO) - top;
const can = await sharp(pixels, { raw: { width: info.width, height: info.height, channels: 4 } })
  .extract({ left, top, width, height })
  .webp({ quality: 82, alphaQuality: 90, effort: 6 })
  .toBuffer();
await mkdir(resolve(root, 'public/brand/opening'), { recursive: true });
await writeFile(resolve(root, 'public/brand/opening/can.webp'), can);
const backdrop = await sharp(Buffer.from(shot.backdrop, 'base64')).resize(36, 80, { fit: 'fill' }).webp({ lossless: true }).toBuffer();
await writeFile(
  resolve(root, 'src/data/openingBackdrop.json'),
  `${JSON.stringify({ width, height, image: `data:image/webp;base64,${backdrop.toString('base64')}` }, null, 2)}\n`
);
console.log(`can ${width} x ${height}, ${(can.length / 1024).toFixed(0)} KB; backdrop ${backdrop.length} bytes`);
