import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'results.json' }]],
  use: {
    baseURL: process.env.WEB_URL || 'http://localhost:3001',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
});
