import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:8790',
  },
  webServer: {
    command: 'npm run e2e:serve',
    url: 'http://127.0.0.1:8790/api/health',
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      PORT: '8790',
      DATA_DIR: '.e2e-data',
      NO_OPEN: '1',
    },
  },
});
