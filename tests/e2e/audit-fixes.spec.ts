import { test, expect, type Page } from '@playwright/test';

/** Faults found by the December 30 audit, so they stay fixed. */
const open = async (page: Page, path: string, width: number, height: number, locale = 'en') => {
  await page.addInitScript((l) => {
    window.localStorage.setItem('grizzly_notice_v1', '1');
    window.localStorage.setItem('grizzly_locale', l);
  }, locale);
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await page.waitForFunction(() => ['complete', 'none'].includes(document.documentElement.dataset.loader ?? ''), null, { timeout: 45_000 });
};

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`home ${size.width}px: Contact in the menu shows the footer and stays there`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page, '/', size.width, size.height);
    await page.locator('.menu-toggle').click();
    await page.locator('.site-menu a[href="#site-footer"]').click();
    await page.waitForTimeout(3500);
    await expect(page.locator('.site-footer__copyright')).toBeInViewport();
  });
}

test('menu on phones: the can never touches a page name', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844]]) {
    await open(page, '/shop', width, height);
    await page.locator('.menu-toggle').click();
    await page.waitForTimeout(1200);
    const hits = await page.evaluate(() => {
      const can = document.querySelector('.site-menu__can img')!.getBoundingClientRect();
      return Array.from(document.querySelectorAll('.site-menu__link')).filter((link) => {
        const range = document.createRange();
        range.selectNodeContents(link);
        const text = range.getBoundingClientRect();
        return text.right > can.left && text.bottom > can.top && text.top < can.bottom;
      }).length;
    });
    expect(hits, `${width}px`).toBe(0);
  }
});

test('bag line: the can starts at the edge and the price shares its row', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('grizzly_cart_v2', JSON.stringify([{ productSlug: 'peach', packOptionId: 'pack-12', quantity: 1 }])));
  await open(page, '/cart', 390, 844);
  const line = page.locator('.bag-item').first();
  const [row, can, total] = await Promise.all([line.boundingBox(), line.locator('.bag-item__image').boundingBox(), line.locator('.bag-item__total').boundingBox()]);
  expect(can!.x - row!.x).toBeLessThan(2);
  expect(total!.y).toBeLessThan(can!.y + can!.height);
});

test('mix at 320px: the button still says what happened after adding', async ({ page }) => {
  await open(page, '/mix', 320, 568);
  const flavors = page.locator('.builder__palette button');
  for (let i = 0; i < 6; i++) await flavors.nth(i % 3).click();
  await page.locator('.builder__footer .button-primary').click();
  const button = (await page.locator('.builder__footer .button-primary').boundingBox())!;
  expect(button.width).toBeGreaterThan(110);
});

test('Urdu on a phone: the added card is on the screen, and the close button clears the panel title', async ({ page }) => {
  await open(page, '/products/cold-coffee', 390, 844, 'ur');
  await page.locator('.pdp-buy__add').click();
  const card = (await page.locator('.added-card').boundingBox())!;
  expect(card.x).toBeGreaterThanOrEqual(0);
  expect(card.x + card.width).toBeLessThanOrEqual(390);
  await page.locator('.info-toggle').click();
  await page.waitForTimeout(900);
  const clear = await page.evaluate(() => {
    const close = Array.from(document.querySelectorAll('.drawer__close')).map((b) => b.getBoundingClientRect()).find((b) => b.width)!;
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('.drawer h2, [role="dialog"] h2')!);
    return Array.from(range.getClientRects()).every((line) => line.left >= close.right || line.right <= close.left || line.top >= close.bottom || line.bottom <= close.top);
  });
  expect(clear).toBe(true);
});

test('no sideways overflow: Urdu product page at 1024px, home at 768px', async ({ page }) => {
  await open(page, '/products/cold-coffee', 1024, 768, 'ur');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await open(page, '/', 768, 1024);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('product titles fit a 320px phone', async ({ page }) => {
  for (const slug of ['strawberry-kiwi', 'blue-raspberry', 'watermelon']) {
    await open(page, `/products/${slug}`, 320, 568);
    const over = await page.locator('#pdp-title').evaluate((title) => {
      const range = document.createRange();
      range.selectNodeContents(title);
      return range.getBoundingClientRect().right - title.getBoundingClientRect().right;
    });
    expect(over, slug).toBeLessThanOrEqual(0.5);
  }
});

test('background decorations stand still on pages that never show them', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, '/shop', 390, 844);
  const running = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.playState === 'running' && ((a.effect as KeyframeEffect | null)?.target as Element | null)?.closest('.atmosphere__fruit, .atmosphere__bubbles, .atmosphere__splash')).length
  );
  expect(running).toBe(0);
});

test('nothing of the home scene stays behind a product opened from it', async ({ page }) => {
  await open(page, '/', 1440, 900);
  await page.waitForFunction(() => ['complete', 'none'].includes(document.documentElement.dataset.loader ?? ''), null, { timeout: 30_000 });
  type Mesh = { visible: boolean; renderOrder: number };
  const lettersShown = () =>
    page.evaluate(() =>
      (window as unknown as { __GRIZZLY_SCENE__: { scene: { children: Mesh[] } } }).__GRIZZLY_SCENE__.scene.children.some((mesh) => mesh.renderOrder === -400 && mesh.visible)
    );
  await page.evaluate(() => {
    const box = document.getElementById('profile')!.getBoundingClientRect();
    window.scrollTo({ top: box.top + window.scrollY, behavior: 'instant' });
  });
  await expect.poll(lettersShown).toBe(true);
  await page.locator('#profile a[href^="/products/"]').first().click();
  await expect(page.locator('#pdp-title')).toBeVisible();
  expect(await lettersShown()).toBe(false);
});

test('the hero arrows stand beside the slider, on screen and clear of the flavor name', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1280, 720], [1920, 1080]]) {
    await open(page, '/', width, height);
    await page.waitForFunction(() => ['complete', 'none'].includes(document.documentElement.dataset.loader ?? ''), null, { timeout: 30_000 });
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
    const slider = await box('.flavor-slider');
    const title = await box('.hero__title-wrap');
    const prev = await box('[aria-label="Previous flavor"]');
    const next = await box('[aria-label="Next flavor"]');
    expect(prev.x, `${width}`).toBeGreaterThanOrEqual(8);
    expect(next.x + next.width, `${width}`).toBeLessThanOrEqual(width - 8);
    expect(prev.x + prev.width, `${width}`).toBeLessThanOrEqual(slider.x - 8);
    expect(next.x, `${width}`).toBeGreaterThanOrEqual(slider.x + slider.width + 8);
    expect(prev.y, `${width}`).toBeGreaterThanOrEqual(title.y + title.height);
    expect(Math.min(prev.width, prev.height), `${width}`).toBeGreaterThanOrEqual(44);
  }
});
