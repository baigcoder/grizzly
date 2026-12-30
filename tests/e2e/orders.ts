import { test, type Page } from '@playwright/test';

/** Answers the order request in place of the database, and returns what was sent. Skips on a build with ordering closed. */
export async function answerOrders(page: Page, answer: { status: number; body: unknown } | 'offline' = { status: 200, body: { reference: 'GE-7A3F9C' } }) {
  const sent: Array<Record<string, unknown>> = [];
  await page.route('**/orders-test/**', async (route) => {
    sent.push(route.request().postDataJSON().p_order);
    if (answer === 'offline') return route.abort();
    await new Promise((resolve) => setTimeout(resolve, 600)); // long enough to see the busy button
    return route.fulfill({ status: answer.status, json: answer.body });
  });
  return sent;
}

/** Call on /checkout with a filled bag. */
export async function needsOpenOrdering(page: Page) {
  await page.getByRole('heading', { level: 1, name: 'Checkout' }).waitFor();
  test.skip(await page.getByText('Online ordering isn’t open yet.').isVisible(), 'this build has ordering closed');
}

export async function fillDetails(page: Page) {
  await page.getByLabel('Full name').fill('Ayesha Khan');
  await page.getByLabel('Mobile number').fill('0300 1234567');
  await page.getByLabel('Street address').fill('12 Canal View Road');
  await page.getByLabel('City', { exact: true }).fill('Lahore');
  await page.getByLabel('Province or territory').selectOption('Punjab');
}
