// The project's end-to-end tests in the installed Chrome with the real graphics card (playwright.config.ts draws in
// software, which is slow enough here to time out). Build with ORDERS_URL=http://localhost:4173/orders-test and
// ORDERS_KEY=test (ordering open, answered by the tests), then serve it: npx vite preview --port 4173 --strictPort
// npx playwright test -c scripts/qa/playwright.gpu.config.mjs [spec names]
export default {
  testDir: '../../tests/e2e',
  outputDir: '../../test-results/gpu',
  timeout: 90_000,
  globalTimeout: 900_000,
  expect: { timeout: 8_000 },
  workers: 2,
  retries: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:4173',
    channel: 'chrome',
    actionTimeout: 15_000,
    screenshot: 'only-on-failure',
    contextOptions: { reducedMotion: 'reduce' },
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force-high-performance-gpu'] },
  },
};
