// Every scroll hitch over 40 ms, with where it happened. Each run is a fresh browser: a browser keeps compiled drawing
// programs, so a second run in the same one hides the hitches a first-time visitor gets.
// node scripts/qa/cold.mjs <baseUrl> <width> <height> <sections> [variant...]   (FROM=7 starts at section 7)
// To find a culprit, add a variant below that switches one style off, and compare it with "plain".
import { chromium } from 'playwright';
const [, , base, w = '1440', h = '900', sections = '6', ...names] = process.argv;
const mobile = +w < 768;
const VARIANTS = {
  plain: '',
  nogradients: '*,*::before,*::after{background-image:none!important}',
  nomasks: '*,*::before,*::after{mask:none!important;-webkit-mask:none!important}',
  noheader: '.site-header{display:none!important}',
};
for (const name of names.length ? names : ['plain']) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force-high-performance-gpu'] });
  const context = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: mobile ? 3 : 1, hasTouch: mobile, isMobile: mobile });
  const page = await context.newPage();
  await page.addInitScript((css) => {
    window.__long = [];
    new PerformanceObserver((list) => list.getEntries().forEach((e) => window.__long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
    if (css) new MutationObserver((_, self) => {
      if (!document.documentElement) return;
      self.disconnect();
      document.documentElement.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
    }).observe(document, { childList: true });
  }, VARIANTS[name]);
  const start = Date.now();
  await page.goto(`${base}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => ['complete', 'none'].includes(document.documentElement.dataset.loader), null, { timeout: 45000 });
  const ready = Date.now() - start;
  await page.waitForTimeout(2000);
  await page.mouse.move(+w / 2, +h / 2);
  await page.evaluate(() => {
    window.__hitches = [];
    let last = performance.now();
    const frame = (now) => {
      if (now - last > 40) window.__hitches.push([Math.round(now - last), +window.__GRIZZLY_SCENE__.sectionPosition.toFixed(2)]);
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  for (let i = +(process.env.FROM ?? 1); i <= +sections; i += 1) {
    if (mobile) await page.evaluate((n) => window.scrollTo({ top: document.querySelectorAll('.home > .home-section')[n].getBoundingClientRect().top + scrollY, behavior: 'smooth' }), i);
    else await page.mouse.wheel(0, i > 7 ? 1100 : 120);
    await page.waitForTimeout(1900);
  }
  const [hitches, long] = await page.evaluate(() => [window.__hitches, window.__long]);
  console.log(name, `${w}px`, `ready ${ready} ms`, 'hitches [ms, section]', JSON.stringify(hitches), 'load freezes [at, ms]', JSON.stringify(long));
  await browser.close();
}
