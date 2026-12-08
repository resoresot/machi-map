import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  retries: 0,
  workers: 2,
  reporter: [['list'], ['html', { outputFolder: 'docs/verification/playwright-report', open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:5318', trace: 'retain-on-failure', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' },
  webServer: { command: 'npm -w apps/web run preview', url: 'http://127.0.0.1:5318', reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: 'chromium-390', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } },
    { name: 'chromium-360', use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, hasTouch: true, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }, grep: /@layout/ },
    { name: 'chromium-430', use: { ...devices['Desktop Chrome'], viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, hasTouch: true, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }, grep: /@layout/ },
    { name: 'chromium-1280', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }, grep: /@layout|@desktop/ },
    { name: 'webkit-390', use: { ...devices['iPhone 14'], viewport: { width: 390, height: 844 } }, grep: /@layout|@core/ },
  ],
});
