import { expect, test, type Page } from '@playwright/test';

const open = async (page: Page, width = 390, height = 844) => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => localStorage.setItem('grizzly_notice_v1', '1'));
  await page.goto('/shop');
  await expect(page.locator('.shop-can')).toHaveCount(8);
};
const mango = (page: Page) => page.locator('.shop-can', { hasText: 'Mango Fuego' });

test('one switch sets the pack, its price and its saving for every can', async ({ page }) => {
  await open(page);
  await expect(page.locator('.shop-packs__saving')).toHaveText(['Save 6%', 'Save 10%', 'Save 13%']);
  await page.getByRole('radio', { name: /^12 cans/ }).check({ force: true });
  await expect(page.locator('.shop-can__price', { hasText: /2,700/ })).toHaveCount(8);
  await page.getByRole('button', { name: 'Add Mango Fuego, 12 cans to bag' }).click();
  const line = await page.evaluate(() => JSON.parse(localStorage.getItem('grizzly_cart_v2')!)[0]);
  expect(line).toMatchObject({ productSlug: 'mango-fuego', packOptionId: 'pack-12', quantity: 1 });
  // another size is another line in the bag: its own Add button comes back
  await page.getByRole('radio', { name: /^6 cans/ }).check({ force: true });
  await expect(page.getByRole('button', { name: 'Add Mango Fuego, 6 cans to bag' })).toBeVisible();
  // the choice is still there after a look at a flavor
  await page.locator('.shop-can__link').first().click();
  await expect(page.locator('#pdp-title')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('radio', { name: /^6 cans/ })).toBeChecked();
});

test('Add turns into a stepper, back to Add at zero, and the keyboard keeps its place', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add Mango Fuego, 1 can to bag' }).focus();
  await page.keyboard.press('Enter');
  const more = mango(page).getByRole('button', { name: /^Increase/ });
  await expect(more).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(mango(page).locator('output')).toHaveText('2');
  const fewer = mango(page).getByRole('button', { name: /^Decrease/ });
  await fewer.click();
  await fewer.click();
  await expect(page.getByRole('button', { name: 'Add Mango Fuego, 1 can to bag' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Bag, empty' })).toBeVisible();
});

test('the free delivery line follows the bag', async ({ page }) => {
  await open(page);
  const note = page.locator('.shop-bar__notes p');
  await expect(note).toContainText(/Free delivery from Rs\s?3,000/);
  await page.getByRole('radio', { name: /^12 cans/ }).check({ force: true });
  await page.getByRole('button', { name: /^Add Peach/ }).click();
  await expect(note).toContainText(/Add Rs\s?300 more/);
  await page.getByRole('button', { name: /^Add Watermelon/ }).click();
  await expect(note).toHaveText('Your order has free delivery.');
});

test('nothing in a can’s card leaves its column, at any size', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1024, 768], [1440, 900]]) {
    await open(page, width, height);
    await page.getByRole('radio', { name: /^24 cans/ }).check({ force: true });
    const add = page.getByRole('button', { name: /^Add Mango Fuego/ });
    if (await add.count()) await add.click();
    const out = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.shop-can')).flatMap((card) => {
        const column = card.getBoundingClientRect();
        return Array.from(card.querySelectorAll('.shop-can__name, .shop-can__edition, .shop-can__price, .shop-can__control > *'))
          .filter((el) => el.getBoundingClientRect().right > column.right + 1 || el.scrollWidth > el.clientWidth + 1)
          .map((el) => `${el.className}: ${el.textContent}`);
      })
    );
    expect(out, `${width}px`).toEqual([]);
    const names = await page.locator('.shop-can__title').evaluateAll((els) => els.slice(4, 6).map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(names[0], `${width}px: names level beside a limited can`).toBe(names[1]);
  }
});
