import { expect, test, type Page } from '@playwright/test';

interface TestScene {
  rotateProduct(dx: number, dy: number): void;
  productViewerRotation: { x: number; y: number };
  cans: { getObjectByName(name: string): { rotation: { x: number }; visible: boolean } | undefined; rotation: { x: number } }[];
  crackOpen(): void;
  featuredCanIndex(): number;
}
const ready = (page: Page) => page.waitForFunction(() => ['complete', 'none'].includes(document.documentElement.dataset.loader ?? '') && document.documentElement.dataset.sceneBuilt === 'true');

test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('grizzly_notice_v1', '1')));

test('product page: a drag down shows the lid, a drag up the base', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/products/mango-fuego');
  await ready(page);
  const pitch = () => page.evaluate(() => (window as unknown as { __GRIZZLY_SCENE__: TestScene }).__GRIZZLY_SCENE__.productViewerRotation.x);
  const box = (await page.locator('.pdp-stage').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 200, { steps: 8 });
  await expect.poll(pitch).toBeGreaterThan(0.95);
  await page.mouse.move(x, y - 200, { steps: 12 });
  await expect.poll(pitch).toBeLessThan(-0.9);
  await page.mouse.up();
  await expect(page.locator('.pdp-stage')).toHaveClass(/is-used/);
  expect(errors).toEqual([]);
});

test('home: cracking the can lifts the ring and opens the lid, then closes it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await ready(page);
  const read = () =>
    page.evaluate(() => {
      const scene = (window as unknown as { __GRIZZLY_SCENE__: TestScene }).__GRIZZLY_SCENE__;
      const can = scene.cans[scene.featuredCanIndex()];
      return { ring: can.getObjectByName('TabPivot')!.rotation.x, open: can.getObjectByName('Opening')!.visible };
    });
  expect(await read()).toEqual({ ring: 0, open: false });
  await page.waitForTimeout(1500);
  await page.keyboard.press('o');
  await expect.poll(async () => (await read()).open).toBe(true);
  expect((await read()).ring).toBeGreaterThan(0.5); // up, not down through the lid
  await expect.poll(read, { timeout: 8000 }).toEqual({ ring: 0, open: false });
});
