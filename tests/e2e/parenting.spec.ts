import { expect, test } from '@playwright/test';

test('年間カレンダーから地図を開き、展開した予定とスクロール位置を復元する @core', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-06T01:00:00Z'));
  await page.goto('/');
  await page.getByRole('button', { name: '子育て', exact: true }).click();
  await expect(page.getByRole('heading', { name: '今日、予約なしで行ける場所' })).toBeVisible();
  await page.getByRole('button', { name: '年間カレンダー', exact: true }).click();
  const day = page.locator('[data-schedule-date="2026-12-11"]');
  const penguin = day.getByRole('button', { name: /ぺんぎんおやこ広場/ });
  await penguin.click();
  const map = day.getByRole('button', { name: '地図で見る' });
  await expect(day.getByRole('article')).toContainText('2階 中会議室');
  await map.scrollIntoViewIfNeeded();
  const list = page.getByRole('region', { name: '年間の予定' });
  const before = await list.evaluate((el) => el.scrollTop);
  await map.click();
  await expect(page.getByRole('dialog', { name: '会場の案内' })).toContainText('2階 中会議室');
  await expect(page.locator('[data-parenting-venue="ryokuen-kouryu-center"]')).toHaveCount(1);
  await page.getByRole('button', { name: '予定に戻る' }).click();
  await expect(penguin).toHaveAttribute('aria-expanded', 'true');
  await expect(map).toBeFocused();
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(before);
  await expect(page.locator('[data-parenting-venue]')).toHaveCount(0);
  await map.click();
  await page.reload();
  await expect(page.locator('[data-parenting-venue="ryokuen-kouryu-center"]')).toHaveCount(1);
  await page.goBack();
  await expect(penguin).toHaveAttribute('aria-expanded', 'true');
});

test('今日の掲載がなければ次の予約不要の予定を開け、今日付近へ戻れる @layout', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-06T01:00:00Z'));
  await page.goto('/parenting');
  await expect(page.getByText('今日、予約なしで行ける子育て施設・広場の掲載はありません')).toBeVisible();
  await expect(page.getByRole('button', { name: '年間カレンダーを見る' })).toBeVisible();
  await page.getByRole('button', { name: '次の予約不要の予定 · 12月7日（月）' }).click();
  await expect(page).toHaveURL(/view=calendar&date=2026-12-07$/);
  const list = page.getByRole('region', { name: '年間の予定' });
  const next = list.locator('[data-schedule-date="2026-12-07"]');
  await expect(next.getByRole('button', { name: /ひろばの自由利用.*12:30〜15:00.*予約不要/ }))
    .toHaveAttribute('aria-expanded', 'true');
  await expect(next).toBeInViewport();
  await expect(list.locator('[data-schedule-date="2026-12-06"]')).toHaveCount(0);
  await expect(list.locator('time[datetime="2026-12-05"]')).toHaveClass(/is-saturday/);
  await expect(list.locator('[data-schedule-date="2026-12-05"]')).toHaveClass(/is-past/);
  await expect(list.getByRole('heading', { name: '2026年4月' })).toHaveCount(1);
  await expect(list.getByRole('heading', { name: '2027年3月' })).toHaveCount(1);
  await list.evaluate((el) => { el.scrollTop = 0; });
  await page.getByRole('button', { name: '今日へ' }).click();
  await expect(next).toBeInViewport();
  const centerOffset = await next.evaluate((row) => {
    const bounds = row.getBoundingClientRect();
    const scrollport = row.closest('.parenting-calendar-list')!.getBoundingClientRect();
    return Math.abs((bounds.top + bounds.bottom - scrollport.top - scrollport.bottom) / 2);
  });
  expect(centerOffset).toBeLessThan(12);
});

test('今日の予約不要と要予約を分け、旧年間リンクでも指定の予定を展開する @layout', async ({ page }) => {
  if (page.viewportSize()!.width === 390) await page.setViewportSize({ width: 375, height: 812 });
  await page.clock.setFixedTime(new Date('2026-12-07T01:00:00Z'));
  await page.goto('/parenting');
  const walkIn = page.getByRole('heading', { name: '今日、予約なしで行ける場所' });
  const booking = page.getByRole('heading', { name: '今日のイベント（要予約・相談可）' });
  await expect(walkIn).toBeVisible();
  await expect(booking).toBeVisible();
  expect((await walkIn.boundingBox())!.y).toBeLessThan((await booking.boundingBox())!.y);
  await expect(page.getByRole('article').filter({ hasText: 'ひろばの自由利用' })).toContainText('予約不要');
  await expect(page.getByRole('article').filter({ hasText: '赤ちゃんタイム' })).toContainText('要予約');

  await page.goto('/parenting?view=year&date=2027-01-28');
  const list = page.getByRole('region', { name: '年間の予定' });
  const day = list.locator('[data-schedule-date="2027-01-28"]');
  const event = day.getByRole('button', { name: /赤ちゃん教室/ });
  if (await event.getAttribute('aria-expanded') === 'false') await event.click();
  await expect(day.getByRole('article')).toContainText('1階 会議室');
  expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await expect(list).toBeInViewport({ ratio: 0.99 });
});

test('会場への直リンクから元の日付と予定を開ける @core', async ({ page }) => {
  await page.goto('/?venue=pikkoro-play&view=calendar&date=2026-12-07');
  await expect(page.getByRole('dialog', { name: '会場の案内' })).toContainText('ジスタス 2階');
  await expect(page.locator('[data-parenting-venue="pikkoro-hiroba"]')).toHaveCount(1);
  await page.getByRole('button', { name: '予定に戻る' }).click();
  const day = page.locator('[data-schedule-date="2026-12-07"]');
  await expect(day.getByRole('button', { name: /ひろばの自由利用/ })).toHaveAttribute('aria-expanded', 'true');
});
