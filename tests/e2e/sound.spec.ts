import { expect, test, type Page } from '@playwright/test';

/** Every tone started, by its first pitch: 2050 = another can, 342 = tap, 66 = the dive, 72 = a benefit chapter. */
const heard = (page: Page) => page.evaluate(() => (window as unknown as { __tones: number[] }).__tones.splice(0));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('grizzly_notice_v1', '1');
    const tones: number[] = [];
    (window as unknown as { __tones: number[] }).__tones = tones;
    const set = AudioParam.prototype.setValueAtTime;
    AudioParam.prototype.setValueAtTime = function (value: number, at: number) {
      if ([2050, 342, 66, 72].includes(value)) tones.push(value);
      return set.call(this, value, at);
    };
  });
  await page.goto('/');
  await page.waitForFunction(() => ['complete', 'none'].includes(document.documentElement.dataset.loader ?? ''), null, { timeout: 30_000 });
});

const jump = async (page: Page, id: string, share = 0) => {
  await page.evaluate(
    ([target, part]) => {
      const box = document.getElementById(target as string)!.getBoundingClientRect();
      window.scrollTo({ top: box.top + window.scrollY + box.height * (part as number), behavior: 'instant' });
    },
    [id, share] as const
  );
  await page.waitForTimeout(400);
};

test('the page is silent until sound is turned on', async ({ page }) => {
  await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
  await page.waitForTimeout(400);
  expect(await heard(page)).toEqual([]);
});

test('the dive sounds once on the way down, benefit chapters both ways, Zamzam never', async ({ page }) => {
  await page.locator('.sound-toggle').click();
  expect(await heard(page)).toEqual([342]);
  await page.evaluate(() => window.scrollTo({ top: 200, behavior: 'instant' }));
  await page.waitForTimeout(400);
  expect(await heard(page)).toEqual([66]);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(400);
  expect(await heard(page)).toEqual([]);

  await jump(page, 'profile');
  await heard(page);
  await jump(page, 'benefits-1');
  await jump(page, 'benefits-2');
  await jump(page, 'benefits-3');
  expect(await heard(page)).toEqual([72, 72, 72]);
  await jump(page, 'benefits-4');
  expect(await heard(page)).toEqual([]);
  await jump(page, 'benefits-3');
  expect(await heard(page)).toEqual([72]);

  await page.locator('.sound-toggle').click();
  await jump(page, 'benefits-2');
  expect(await heard(page)).toEqual([]);
});

test('the sound button is a speaker that shows its state', async ({ page }) => {
  const button = page.getByRole('button', { name: 'Sound', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(button).toHaveText('');
  await expect(button.locator('.sound-toggle__wave')).toHaveCount(0);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button.locator('.sound-toggle__wave')).toHaveCount(2);
  const box = (await button.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
});
