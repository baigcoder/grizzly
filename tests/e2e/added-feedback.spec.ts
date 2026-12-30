import { test, expect, type Page } from '@playwright/test';

/** Adding shows a can flying to the bag, then a card naming what went in, on every page with an Add button that stays open. */
const ready = (page: Page) =>
  page.waitForFunction(() => ['complete', 'none'].includes(document.documentElement.dataset.loader ?? ''), null, { timeout: 45_000 });

for (const size of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`shop ${size.width}px: the can flies from the tapped button and a card names it`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' }); // the suite runs reduced by default
    await page.addInitScript(() => window.localStorage.setItem('grizzly_notice_v1', '1'));
    await page.setViewportSize(size);
    await page.goto('/shop');
    await ready(page);
    await page.getByRole('button', { name: /^Add Mango Fuego/ }).click();
    await expect(page.locator('.fly-can')).toHaveCount(1);
    const card = page.locator('.added-card');
    await expect(card).toContainText('Mango Fuego, 1 can');
    await expect(page.locator('.fly-can')).toHaveCount(0);
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    await expect(card).toHaveCount(0, { timeout: 5_000 });
  });
}

test('phone product page: the can leaves from the sticky bar, and a double tap adds once', async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => window.localStorage.setItem('grizzly_notice_v1', '1'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/products/peach');
  await ready(page);
  await page.evaluate(() => {
    const main = document.querySelector('.pdp-buy__add')!;
    window.scrollTo(0, main.getBoundingClientRect().bottom + window.scrollY + 200);
  });
  const add = page.locator('.pdp-buybar.is-visible').getByRole('button', { name: /add to bag/i });
  await expect(add).toBeVisible();
  const startsAt = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new MutationObserver((_, watcher) => {
          const can = document.querySelector<HTMLElement>('.fly-can');
          if (!can) return;
          watcher.disconnect();
          resolve(parseFloat(can.style.top));
        }).observe(document.body, { childList: true });
      })
  );
  await add.dblclick();
  expect(await startsAt).toBeGreaterThan(700);
  await expect(page.locator('.added-card')).toContainText('Peach');
  await expect(page.getByRole('button', { name: /^Bag, 1 item/ })).toBeVisible();
});

test('reduced motion: the card shows without a flight', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/shop');
  await ready(page);
  await page.getByRole('button', { name: /^Add Mango Fuego/ }).click();
  await expect(page.locator('.added-card')).toContainText('Mango Fuego');
  await expect(page.locator('.fly-can')).toHaveCount(0);
});
