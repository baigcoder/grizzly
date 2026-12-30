import { expect, test, type Page } from '@playwright/test';
import { answerOrders, fillDetails, needsOpenOrdering } from './orders';

/** What happens when an order does not go through, and what checkout says while ordering is closed. */
async function openCheckout(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('grizzly_notice_v1', '1');
    window.localStorage.setItem('grizzly_cart_v2', JSON.stringify([{ productSlug: 'watermelon', packOptionId: 'pack-6', quantity: 1 }]));
  });
  await page.goto('/checkout');
}

test('lost connection: says so, keeps the bag and details, and a retry is the same order', async ({ page }) => {
  const sent = await answerOrders(page, 'offline');
  await openCheckout(page);
  await needsOpenOrdering(page);
  await fillDetails(page);
  await page.getByRole('button', { name: 'Place order' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('the connection failed');
  await expect(alert).toBeFocused();
  await expect(page.getByLabel('Full name')).toHaveValue('Ayesha Khan');
  await expect(page.getByRole('button', { name: 'Bag, 1 item' })).toBeVisible();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].requestId).toBe(sent[0].requestId);
});

for (const [message, text] of [['price-changed', 'Prices have changed'], ['too-many-orders', 'Wait an hour'], ['already-placed', 'first try did reach us'], ['invalid-details', 'could not be accepted']]) {
  test(`refused (${message}): explains it and never shows a confirmation`, async ({ page }) => {
    await answerOrders(page, { status: 400, body: { message } });
    await openCheckout(page);
    await needsOpenOrdering(page);
    await fillDetails(page);
    await page.getByRole('button', { name: 'Place order' }).click();
    await expect(page.getByRole('alert')).toContainText(text);
    await expect(page.getByRole('heading', { name: /Thank you/ })).toHaveCount(0);
  });
}

test('ordering closed: says so, asks for no details, keeps the bag', async ({ page }) => {
  await openCheckout(page);
  await page.getByRole('heading', { level: 1, name: 'Checkout' }).waitFor();
  test.skip(await page.getByRole('button', { name: 'Place order' }).isVisible(), 'this build has ordering open');
  await expect(page.getByRole('note').first()).toContainText('Online ordering isn’t open yet.');
  await expect(page.getByLabel('Mobile number')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bag, 1 item' })).toBeVisible();
});
