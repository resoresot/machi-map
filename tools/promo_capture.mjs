// Capture promo assets for Threads/SNS (Fable D6-3): 15s 390x844 demo video + 3 stills.
import { chromium } from '@playwright/test';
import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://127.0.0.1:5318/';
const outDir = process.argv[3] ?? 'docs/verification/promo';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  recordVideo: { dir: outDir, size: { width: 390, height: 844 } },
});
const page = await ctx.newPage();
await page.goto(url);
await page.waitForTimeout(5500);
await page.screenshot({ path: join(outDir, '01_map_top.png') });

// Tap a shop to open detail panel & save favorite
await page.goto(new URL('/s/gusto-ryokuentoshi', url).toString());
await page.waitForTimeout(4500);
await page.screenshot({ path: join(outDir, '02_spot_detail.png') });
await page.getByRole('button', { name: 'お気に入りに保存' }).first().click().catch(() => {});
await page.waitForTimeout(1800);

// Open Features tab
await page.getByRole('button', { name: '特集' }).click();
await page.waitForTimeout(1800);
await page.screenshot({ path: join(outDir, '03_features.png') });
await page.waitForTimeout(1200);

const videoPath = await page.video()?.path();
await ctx.close();
await browser.close();
if (videoPath) renameSync(videoPath, join(outDir, 'demo_390x844.webm'));
console.log('promo assets saved to', outDir);
