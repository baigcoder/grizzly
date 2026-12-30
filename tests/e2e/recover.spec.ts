import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/** Answers "not found" to files matching `file`, for the first `times` page loads (as during an update). */
async function breakFiles(page: Page, file: RegExp, times: number) {
  const seen = { loads: 0, refused: 0 };
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) seen.loads += 1;
  });
  await page.route(file, async (route) => {
    // the healing fetch goes past the browser's store and finds the file; the page's own request does not
    const healing = route.request().resourceType() === 'fetch';
    if (healing || seen.loads > times) return route.fallback();
    seen.refused += 1;
    return route.fulfill({ status: 404, contentType: 'text/html', body: 'not found' });
  });
  return seen;
}

test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('grizzly_notice_v1', '1')));

for (const [name, file, url, sign] of [
  ['the app itself', /\/assets\/index-[^/]+\.js$/, '/shop', '.shop-can'],
  ['its library', /\/assets\/vendor-react-[^/]+\.js$/, '/shop', '.shop-can'],
  ['a page', /\/assets\/ShopPage-[^/]+\.js$/, '/shop', '.shop-can'],
] as const) {
  test(`${name} missing during an update: the page comes back by itself`, async ({ page }) => {
    const seen = await breakFiles(page, file, 1);
    await page.goto(url);
    await expect(page.locator(sign).first()).toBeVisible({ timeout: 20_000 });
    expect(seen.refused).toBeGreaterThan(0);
    expect(seen.loads).toBe(2);
  });
}

/**
 * The real thing, with the browser's store in play (page.route switches it off): the host answers "not found, keep that
 * for a year" once, and has the file from then on. A plain refresh would go on finding the stored answer.
 */
for (const chunk of ['index', 'ShopPage']) {
  test(`a stored "not found" for ${chunk} is replaced`, async ({ page }) => {
    const file = readdirSync('dist/assets').find((name) => name.startsWith(`${chunk}-`) && name.endsWith('.js'))!;
    const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
    let asked = 0;
    let healing = false;
    const server = createServer((req, res) => {
      const path = (req.url ?? '/').split('?')[0];
      const onDisk = join('dist', extname(path) ? path : `${path}/index.html`);
      const refused = (path === `/assets/${file}` && ++asked === 1) || (path === '/recover.js' && !healing);
      const found = !refused && existsSync(onDisk);
      res.writeHead(found ? 200 : 404, {
        'content-type': found ? types[extname(onDisk)] ?? 'application/octet-stream' : 'text/html',
        'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
      });
      res.end(found ? readFileSync(onDisk) : 'not found');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/shop`;
      // without the recovery: a refresh does not even ask for the file again
      await page.goto(url);
      await page.reload();
      await page.waitForTimeout(1000);
      await expect(page.locator('.shop-can')).toHaveCount(0);
      expect(asked).toBe(1);
      healing = true;
      await page.goto(url);
      await expect(page.locator('.shop-can').first()).toBeVisible({ timeout: 20_000 });
      expect(asked).toBeGreaterThan(1); // fetched afresh
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
}

test('the 3D code missing: home reloads once and gets its scene', async ({ page }) => {
  const seen = await breakFiles(page, /\/assets\/sceneManager-[^/]+\.js$/, 1);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.sceneBuilt).catch(() => ''), { timeout: 40_000 }).toBe('true');
  expect(seen.loads).toBe(2);
});

test('a page that stays missing: a few reloads at most, then a message with a way on', async ({ page }) => {
  const seen = await breakFiles(page, /\/assets\/ShopPage-[^/]+\.js$/, 99);
  await page.goto('/shop');
  await expect(page.getByRole('heading', { name: 'This page didn’t load' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  const loads = seen.loads;
  expect(loads).toBeLessThanOrEqual(3);
  await page.waitForTimeout(3000);
  expect(seen.loads).toBe(loads);
});

test('no connection: the page stays, with a message, and is not reloaded', async ({ page }) => {
  let loads = 0;
  await page.route(/\/assets\/AboutPage-[^/]+\.js$/, (route) => route.abort());
  await page.goto('/privacy');
  await expect(page.locator('main h1')).toBeVisible();
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame() && frame.url().endsWith('/about')) loads += 1;
  });
  await page.context().setOffline(true);
  await page.locator('.site-footer a[href="/about"]').click();
  await expect(page.getByRole('heading', { name: 'This page didn’t load' })).toBeVisible({ timeout: 20_000 });
  expect(loads).toBeLessThanOrEqual(1); // the click's own change of address
  await expect(page.locator('.site-header')).toBeVisible();
});
