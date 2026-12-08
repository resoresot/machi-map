import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { waitMapSettled } from './helpers';

for (const path of ['/', '/?spots=kodomo-shizen-koen,duemani', '/s/kodomo-shizen-koen', '/s/duemani', '/features', '/favorites', '/list', '/about', '/report?spot=shiki-no-michi']) {
  test(`T18 axe: ${path} @core`, async ({ page }) => {
    await page.goto(path);
    if (path === '/' || path.startsWith('/?') || path.startsWith('/s/')) await waitMapSettled(page); else await page.waitForTimeout(800);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('.maplibregl-canvas').analyze();
    const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });
}
test('T18 reduced motion: 初期表示ですぐ既定の傾き', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForFunction(() => !!document.querySelector('[data-map-spot]'), null, { timeout: 45_000 });
  expect(await page.evaluate(() => (window as unknown as { __map: { getPitch(): number } }).__map.getPitch())).toBeGreaterThan(40);
});
test('T18 キーボード: アイコンにフォーカスして Enter で詳細', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  await page.locator('.map-keyboard-spot').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet')).toHaveCount(0);
});
