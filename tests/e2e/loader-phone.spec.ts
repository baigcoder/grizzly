import { devices, expect, test } from '@playwright/test';

/** Phones: the brand loader is painted from the HTML, fills, and leaves only once the hero is in place behind it. */
const { defaultBrowserType: _browser, ...phone } = devices['Pixel 7'];
test.use({ ...phone });

test('the logo is up before any script has run', async ({ page }) => {
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#opening .loader__mark-base')).toBeVisible();
  await expect(page.locator('#opening .loader__mark')).toContainText(/grizzly/i);
});

for (const url of ['/', '/#flavor=mango-fuego']) {
  test(`${url}: the loader opens onto a finished hero and leaves nothing behind`, async ({ page }) => {
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        const root = document.documentElement;
        if (root?.dataset.loader !== 'exit') return;
        observer.disconnect();
        // what stands under the loader at the moment it starts to fade
        (window as unknown as { atExit: unknown }).atExit = {
          covered: !!document.getElementById('opening'),
          held: root.dataset.loading === 'true',
          rail: !!document.querySelector('.chapter-rail'),
          header: getComputedStyle(document.querySelector('.site-header')!).visibility,
        };
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-loader'] });
    });
    await page.goto(url);
    await expect(page.locator('html')).toHaveAttribute('data-loader', 'complete', { timeout: 45_000 });
    const atExit = await page.evaluate(() => (window as unknown as { atExit: unknown }).atExit);
    expect(atExit).toEqual({ covered: true, held: false, rail: true, header: 'visible' });
    await expect(page.locator('#opening')).toHaveCount(0);
    await expect(page.locator('.loader')).toHaveCount(0);
    await expect(page.locator('.hero__title-wrap')).toBeVisible();
  });
}
