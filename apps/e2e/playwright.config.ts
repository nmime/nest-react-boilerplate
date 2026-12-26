import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'src',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Every browser has the same address, and the API gives one address 30 requests per second.
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    locale: 'en-US',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'setup', testMatch: '**/*.setup.ts', use: devices['Desktop Chrome'] },
    { name: 'chromium', dependencies: ['setup'], use: devices['Desktop Chrome'] },
  ],
});
