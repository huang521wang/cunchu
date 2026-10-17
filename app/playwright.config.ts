import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));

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
      // 测试用假 whisper 引擎（真组件不能进测试，跑真实转写太慢）
      WHISPER_BIN: path.resolve(here, 'test-fixtures/fake-whisper.mjs'),
      WHISPER_MODEL: path.resolve(here, 'package.json'),
      // 测试用假 OCR（屏幕获取：忽略图片，返回固定文字）
      SCREEN_OCR_CMD: path.resolve(here, 'test-fixtures/fake-ocr.mjs'),
    },
  },
});
