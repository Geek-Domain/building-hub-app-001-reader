import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import base from './vitest.browser.config.mts';

// Use a system Chromium when supplied. No downloaded browser is required.
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['src/__tests__/services/personal-voice.browser.test.tsx'],
    browser: {
      ...base.test?.browser,
      enabled: true,
      provider: playwright({
        launchOptions: process.env['CHROMIUM_PATH'] ? { executablePath: process.env['CHROMIUM_PATH'] } : {},
      }),
      instances: [{ browser: 'chromium' }],
    },
  },
});
