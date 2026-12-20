import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 30000,
  use: {
    baseURL: 'http://localhost:8765',
    viewport: { width: 1920, height: 1080 }, locale: 'he-IL',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node scripts/build.mjs browser && node scripts/serve.mjs 8765 dist/browser',
    url: 'http://localhost:8765',
    reuseExistingServer: false,
  },
});
