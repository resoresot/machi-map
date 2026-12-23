import { test } from '@playwright/test';
import { expect, mapState, noGeoPrompt, shot, waitMapSettled } from './helpers';

const STATION: [number, number] = [139.5218816, 35.4394435];

test.describe('地図トップ', () => {
  test('詳細パネルは本文の高さに収まり、画面を越える本文はスクロールして末尾の操作まで届く @core', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 784 });
    await page.goto('/s/familymart-ryokuentoshi-higashiguchi?season=christmas');
    const sheet = page.getByRole('dialog', { name: 'ファミリーマート 緑園都市駅東口店の詳細' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: '詳しく見る' }).click();
    const body = sheet.locator('.sheet-body');
    const desc = body.locator('.detail-desc');
    await expect(desc).toBeVisible();
    await expect(sheet).toHaveClass(/\bst-full\b/);
    await expect(sheet.getByRole('link', { name: /ルート案内/ })).toBeVisible();
    await expect(sheet.getByRole('link', { name: '電話' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: '共有' })).toBeVisible();

    const ctaBottomGap = () => sheet.evaluate((el) => {
      const actions = [...el.querySelectorAll('.cta-bar a, .cta-bar button')];
      const lastBottom = Math.max(...actions.map((node) => node.getBoundingClientRect().bottom));
      return Math.round(el.getBoundingClientRect().bottom - lastBottom);
    });
    await expect.poll(ctaBottomGap).toBeGreaterThanOrEqual(0);
    await expect.poll(ctaBottomGap).toBeLessThanOrEqual(20);
    await expect.poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);

    await page.setViewportSize({ width: 360, height: 540 });
    await desc.evaluate((el) => { el.textContent = (el.textContent ?? '').repeat(14); });
    await expect.poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(150);
    await body.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    const ctaInSheet = await sheet.evaluate((el) => {
      const s = el.getBoundingClientRect();
      const c = el.querySelector('.cta-bar')!.getBoundingClientRect();
      return c.top >= s.top && c.bottom <= s.bottom + 1;
    });
    expect(ctaInSheet).toBe(true);

    const fullH = (await sheet.boundingBox())!.height;
    await sheet.locator('.sheet-handle').click();
    await expect(sheet).toHaveClass(/\bst-half\b/);
    await expect.poll(async () => (await sheet.boundingBox())!.height).toBeLessThan(fullH - 40);
    await sheet.locator('.sheet-handle').click();
    await expect(sheet).toHaveClass(/\bst-full\b/);

    await sheet.getByRole('button', { name: '閉じる' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/s/familymart-ryokuentoshi-higashiguchi?season=christmas');
    await expect(desc).toBeVisible();
    await expect.poll(ctaBottomGap).toBeGreaterThanOrEqual(0);
    await expect.poll(ctaBottomGap).toBeLessThanOrEqual(20);
  });

  test('T01 初期表示: 駅中心・ズーム約16・傾き・位置許可を求めない @layout @core', async ({ page }, info) => {
    await noGeoPrompt(page);
    await page.goto('/');
    await waitMapSettled(page);
    await expect.poll(async () => (await mapState(page)).renderedSpots.length).toBeGreaterThanOrEqual(6);
    const s = await mapState(page);
    expect(Math.abs(s.zoom - 16.2)).toBeLessThan(0.25);
    expect(s.pitch).toBeCloseTo(32, 1);
    expect(s.bearing).toBe(0);
    expect(Math.abs(s.center[0] - STATION[0])).toBeLessThan(0.003);
    expect(Math.abs(s.center[1] - STATION[1])).toBeLessThan(0.003);
    expect(await page.evaluate(() => (window as unknown as { __geoCalls: number }).__geoCalls)).toBe(0);
    // map area ≥ 60% of the viewport, header+chips compact
    const vp = page.viewportSize()!;
    const stage = await page.locator('.stage').boundingBox();
    const top = await page.locator('.top').boundingBox();
    if (vp.width < 900) {
      expect(stage!.height / vp.height).toBeGreaterThanOrEqual(0.6);
      expect(top!.height).toBeLessThanOrEqual(124);
    }
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
    await shot(page, `T01-initial-${info.project.name}`);
  });

  test('地図は絵だけを表示し、押した駅が混在候補の先頭に来る @core', async ({ page }) => {
    const overlapping = ['ryokuentoshi-station', 'familymart-ryokuentoshi-nishiguchi', 'hearth-brown-ryokuentoshi']
      .map(id => ({ id, lon: STATION[0], lat: STATION[1], level: 0 }));
    await page.route('**/api/v1/icon-placements', route => route.fulfill({ json: overlapping }));
    await page.goto('/');
    await waitMapSettled(page);
    await expect(page.locator('.bubble, .spot-tag, .area-label, .close-floor')).toHaveCount(0);
    const station = page.locator('[data-close-spot="ryokuentoshi-station"]');
    await expect(page.locator('[data-map-spot="ryokuentoshi-station"] img')).toBeVisible();
    await expect.poll(async () => (await mapState(page)).loaded).toBe(true);
    const box = (await station.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const nearby = page.getByRole('dialog', { name: 'この場所のスポット', exact: true });
    await expect(nearby).toBeVisible();
    const rows = nearby.locator('.spot-row-main');
    await expect(rows.first().locator('.spot-row-name')).toHaveText('緑園都市駅');
    await expect(nearby.getByRole('button', { name: /ファミリーマート 緑園都市駅西口店/ })).toBeVisible();
    await expect(nearby.getByRole('button', { name: /ハースブラウン 相鉄緑園都市駅店/ })).toBeVisible();
    const candidates = await rows.allTextContents();
    await rows.first().click();
    await expect(page).toHaveURL(/\/s\/ryokuentoshi-station$/);
    await expect(page.locator('.sheet').getByRole('heading')).toContainText('緑園都市駅');
    await page.getByRole('button', { name: `← この場所のスポット（${candidates.length}件）に戻る`, exact: true }).click();
    await expect(rows).toHaveText(candidates);
  });

  test('地図は絵だけを表示し、手動配置でも初期表示の駅から開ける @core', async ({ page }) => {
    await page.goto('/');
    await waitMapSettled(page);
    await expect.poll(async () => (await mapState(page)).loaded).toBe(true);
    await expect(page.locator('.bubble, .spot-tag, .area-label, .close-floor')).toHaveCount(0);
    const bakery = page.locator('[data-map-spot="hearth-brown-ryokuentoshi"]');
    await expect(bakery).toBeAttached();
    await expect.poll(() => bakery.evaluate((pin: HTMLElement) => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      const manual = map.project([139.5219443, 35.4396367]);
      const original = map.project([139.5216583, 35.4393598]);
      const x = Number(pin.dataset.layoutX), y = Number(pin.dataset.layoutY);
      return Math.hypot(x - manual.x, y - manual.y) < Math.hypot(x - original.x, y - original.y);
    })).toBe(true);
    const station = page.locator('[data-close-spot="ryokuentoshi-station"]');
    await expect(station).toBeVisible();
    const stationImage = page.locator('[data-map-spot="ryokuentoshi-station"] img');
    await expect(stationImage).toBeVisible();
    const box = (await station.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const heading = page.locator('.sheet').getByRole('heading', { name: '緑園都市駅', exact: true });
    const first = page.getByRole('dialog', { name: 'この場所のスポット', exact: true }).locator('.spot-row-name').first();
    await expect.poll(async () => {
      if (new URL(page.url()).pathname === '/s/ryokuentoshi-station' && await heading.isVisible()) return '緑園都市駅';
      return await first.isVisible() ? await first.textContent() : null;
    }).toBe('緑園都市駅');
  });

  test('店舗の地図と詳細で冬の絵に切り替え、通常の絵に戻せる @core', async ({ page }) => {
    await page.goto('/?season=normal');
    await waitMapSettled(page);
    const pin = page.locator('[data-map-spot="lawson-izumi-ryokuen-4"]');
    const hygge = page.locator('[data-map-spot="cafe-curry-hygge"] img');
    await expect(pin.locator('img')).toHaveAttribute('src', /lawson\.books\.v2\.256/);
    await expect(hygge).toHaveAttribute('src', /hygge\.soup-curry\.v1\.256/);
    await expect(page.locator('.close-spot-pad')).toHaveCount(0);
    await expect(page.locator('[data-close-spot="hac-drug-sotetsu-life"],[data-close-spot="sotetsu-rosen-ryokuentoshi"],[data-close-spot="ryokuentoshi-ekimae-post-office"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'クリスマスモードにする' }).click();
    const lawson = /\/(?:shop\.convenience\.lawson\.books\.v2|lawson-izumi-ryokuen-4)\.christmas(?:@|%40)256(?:-[\w-]+)?\.webp(?:\?.*)?$/;
    await expect(pin.locator('img')).toHaveAttribute('src', lawson);
    await expect(hygge).toHaveAttribute('src', /\/(?:shop\.hygge\.soup-curry\.v1|cafe-curry-hygge)\.christmas(?:@|%40)256(?:-[\w-]+)?\.webp(?:\?.*)?$/);
    await expect.poll(() => hygge.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(256);
    await expect(page.locator('.shop-xmas-hat')).toHaveCount(0);
    await expect(page.locator('[data-map-spot="kfc-ryokuentoshi"] img')).toHaveAttribute('src', /\/(?:shop\.kfc\.chicken\.v2|kfc-ryokuentoshi)\.christmas(?:@|%40)256(?:-[\w-]+)?\.webp(?:\?.*)?$/);
    await page.goto('/s/lawson-izumi-ryokuen-4');
    await expect(page.locator('.media-art img')).toHaveAttribute('src', /\/(?:shop\.convenience\.lawson\.books\.v2|lawson-izumi-ryokuen-4)\.christmas(?:-[\w-]+)?\.webp(?:\?.*)?$/);
    await expect.poll(() => page.locator('.media-art img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(256);
    await expect(page.locator('.sheet').getByRole('heading')).toContainText('泉緑園四丁目店');
    await page.goto('/');
    await page.getByRole('button', { name: '通常モードに戻す', exact: true }).click();
    await expect(hygge).toHaveAttribute('src', /hygge\.soup-curry\.v1\.256/);
    await expect.poll(() => hygge.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(256);
    await expect(pin.locator('img')).toHaveAttribute('src', /lawson\.books\.v2\.256/);
    await page.goto('/s/lawson-izumi-ryokuen-4');
    await expect(page.locator('.media-art img')).toHaveAttribute('src', /lawson\.books\.v2\.512/);
  });

  test('T05 ズーム・2D/3D切替 @core', async ({ page }) => {
    await page.goto('/');
    await waitMapSettled(page);
    await page.getByRole('button', { name: '拡大' }).click();
    await page.waitForTimeout(600);
    expect((await mapState(page)).zoom).toBeGreaterThan(16.7);
    await page.getByRole('button', { name: '真上から見る' }).click();
    await expect.poll(async () => (await mapState(page)).pitch).toBe(0);
    await page.getByRole('button', { name: '立体表示に戻す' }).click();
    await expect.poll(async () => (await mapState(page)).pitch).toBeCloseTo(32, 1);
  });

  test('T06 カテゴリ: 絞り込み中が明確・駅は残る・解除できる @core', async ({ page }) => {
    await page.goto('/');
    await waitMapSettled(page);
    await page.locator('.chips .chip', { hasText: 'パン' }).click();
    await expect(page.locator('.chip.is-on')).toHaveText(/パン/);
    await expect(page.locator('.filter-banner')).toContainText('パン');
    await page.waitForTimeout(800);
    const ids = (await mapState(page)).renderedSpots;
    const rel = await page.evaluate(async () => { const m = await (await fetch('/releases/current.json')).json(); return (await (await fetch('/' + m.snapshotPath)).json()).spots as { id: string; category: string }[]; });
    for (const id of ids) expect(['bakery', 'station']).toContain(rel.find((s) => s.id === id)!.category);
    await page.getByRole('navigation', { name: 'カテゴリ' }).getByRole('button', { name: 'すべて' }).click();
    await expect(page.locator('.filter-banner')).toHaveCount(0);
  });
});

test.describe('詳細・保存・共有', () => {
  test('T07 アイコン→詳細(半開きで選択店が見える)→閉じる @layout @core', async ({ page }, info) => {
    await page.goto('/');
    await waitMapSettled(page);
    const picture = page.locator('.map-keyboard-spot:not([data-keyboard-spot="kodomo-shizen-koen"])').first();
    await expect(picture).toBeAttached();
    const id = await picture.getAttribute('data-keyboard-spot');
    await picture.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/s/${id}$`));
    const sheet = page.locator('.sheet');
    await expect(sheet).toBeVisible();
    await expect(page.getByRole('link', { name: /ここへ行く/ })).toBeVisible();
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !(window as unknown as { __map: { isMoving(): boolean } }).__map.isMoving(), null, { timeout: 20_000 });
    // the DOM sprite follows the map on the next frames; wait until it sits on its projected anchor (≤4px)
    const pos = await page.evaluate(async (sid) => { const m = await (await fetch('/releases/current.json')).json(); const r = await (await fetch('/' + m.snapshotPath)).json(); return r.spots.find((x: { id: string }) => x.id === sid).position as [number, number]; }, id);
    await page.waitForFunction((p) => {
      const m = (window as unknown as { __map: { project(q: [number, number]): { y: number } } }).__map;
      const el = document.querySelector('.sel-sprite'); if (!el) return false;
      const st = document.querySelector('.stage')!.getBoundingClientRect().top;
      return Math.abs(el.getBoundingClientRect().bottom - (m.project(p).y + st)) < 6;
    }, pos, { timeout: 10_000 });
    await page.waitForTimeout(800);
    const sel = await page.locator('.sel-sprite').boundingBox();
    const sb = await sheet.boundingBox();
    const top = await page.locator('.top').boundingBox();
    if (page.viewportSize()!.width >= 900) expect(sel!.x + sel!.width).toBeLessThan(sb!.x + 4); // side panel
    else expect(sel!.y + sel!.height).toBeLessThan(sb!.y + 4);                                 // bottom sheet
    expect(sel!.y).toBeGreaterThan(top!.y + top!.height - 20);
    await shot(page, `T07-detail-${info.project.name}`);
    await page.getByRole('button', { name: '閉じる' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('深いリンク: /s/:id は詳細を開き、非公開IDは案内を出す @core', async ({ page }) => {
    await page.goto('/s/patisserie-la-verdure');
    const title = page.getByRole('heading', { name: 'パティスリー・ラ・ベルデュール' });
    await expect(title).toBeVisible();
    await expect(title.getByRole('link')).toHaveAttribute('href', /^https?:/);
    const more = page.getByRole('button', { name: '詳しく見る' });
    if (page.viewportSize()!.width < 900) await more.click();
    await expect(page.locator('.detail').getByText(/^情報確認日 \d{4}\/\d{1,2}\/\d{1,2}$/)).toBeVisible();
    await expect(page.locator('.detail')).not.toContainText('出典：');
    const go = await page.getByRole('link', { name: /ここへ行く/ }).getAttribute('href');
    expect(go).toMatch(/^https:\/\/www\.google\.com\/maps\//);
    await page.goto('/s/ren-omocha-bunko');
    const toyLibrary = page.getByRole('heading', { name: 'おもちゃ文庫', exact: true });
    await expect(toyLibrary).toBeVisible();
    await expect(toyLibrary.getByRole('link')).toHaveCount(0);
    if (page.viewportSize()!.width < 900) await page.getByRole('button', { name: '詳しく見る' }).click();
    await expect(page.locator('.detail').getByText('情報確認日 2026/12/4', { exact: true })).toBeVisible();
    await expect(page.locator('.detail')).not.toContainText('出典：');
    await page.goto('/s/no-such-spot');
    await expect(page.getByRole('heading', { name: /表示できません/ })).toBeVisible();
  });

  test('T07 情報の欠損: 未確認の設備は表示せず、なしとも書かない @core', async ({ page }) => {
    await page.goto('/s/keys-cafe-ryokuentoshi');
    const d = page.locator('.detail');
    await expect(d).toBeVisible();
    await expect(d.getByText(/ベビーカー/)).toHaveCount(0);
    await expect(d).not.toContainText('ベビーカー：なし');
  });

  test('T08 お気に入り: 保存→再読込→一覧→解除 @core', async ({ page }) => {
    await page.goto('/s/le-jardin-du-vert');
    await page.getByRole('button', { name: 'お気に入りに保存' }).click();
    await expect(page.locator('.toast')).toContainText('保存しました');
    await page.reload();
    await page.getByRole('button', { name: 'お気に入り' }).last().click();
    await expect(page.locator('.page-favorites')).toContainText('ル・ジャルダン');
    const stored = await page.evaluate(() => localStorage.getItem('ryokuen:favorites:v1'));
    expect(JSON.parse(stored!)).toEqual({ ids: ['le-jardin-du-vert'], version: 1 });
    await page.getByRole('button', { name: /お気に入りから外す/ }).click();
    await expect(page.locator('.page-favorites')).toContainText('まだ保存したスポットはありません');
  });

  test('T08 ストレージ不可でもセッション内で保存できる', async ({ page }) => {
    await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); }; });
    await page.goto('/s/le-jardin-du-vert');
    await page.getByRole('button', { name: 'お気に入りに保存' }).click();
    await expect(page.locator('.toast')).toContainText('閉じるまで保存');
  });

  test('T10 共有: OSシェアが無いときはコピー。URLに位置もお気に入りも入らない @core', async ({ page, context, browserName }) => {
    test.skip(browserName === 'webkit', 'clipboard permissions are chromium-only in Playwright');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined }); });
    await page.goto('/s/shiki-no-michi');
    await page.getByRole('button', { name: '共有' }).click();
    await expect(page.locator('.toast')).toContainText('コピー');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(/\/s\/shiki-no-michi$/);
    expect(text).not.toMatch(/35\.4|139\.5|favorites/);
  });
});

test.describe('特集・検索・情報', () => {
  test('T09 特集一覧から絶景スポットの4場面を読んで共有する @layout @core', async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined }); });
    await page.goto('/features');
    await expect(page.locator('.feature-card')).toHaveCount(4);
    await page.getByRole('button', { name: /絶景スポット/ }).click();
    await expect(page).toHaveURL(/\/f\/scenic-spots$/);
    const article = page.getByRole('article', { name: '絶景スポット' });
    await expect(article.getByRole('heading', { level: 2 })).toHaveText([
      '三角広場（電車広場）', '緑園稲荷谷公園南の並木道', '四季の径（北の入口）', '緑園東田谷公園',
    ]);
    await expect(article).toContainText('西の遊水池とその先の丘');
    await expect(article).toContainText('公園と相鉄線の間にある坂道');
    const viewpointLink = article.locator('section[aria-labelledby="scenic-title-ryokuen-higashitaya-koen"]')
      .getByRole('link', { name: 'Googleマップで経路' });
    await expect(viewpointLink).toHaveAttribute('href', /destination=35\.437210%2C139\.520232/);
    await expect(article.getByRole('button', { name: '地図で見る' })).toHaveCount(0);
    await expect(article.locator('.spot-row')).toHaveCount(0);
    expect(await article.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const last = article.getByRole('heading', { name: '緑園東田谷公園' });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
    if (browserName === 'chromium') {
      await article.getByRole('button', { name: '共有' }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/f\/scenic-spots$/);
    }
    await page.reload();
    await expect(article).toBeVisible();
  });

  test('他の特集は地図でも見られる @layout @core', async ({ page }) => {
    await page.goto('/f/oyatsu');
    await page.getByRole('button', { name: '地図で見る' }).click();
    await expect(page).toHaveURL(/\?feature=oyatsu$/);
    await expect(page.locator('.filter-banner')).toContainText('特集');
    await page.getByRole('button', { name: '絞り込み結果を一覧で見る' }).click();
    await expect(page).toHaveURL(/\/f\/oyatsu$/);
  });

  test('東田谷公園前の絶景ピンは絶景特集から開いた時だけ公園ピンと並ぶ @core', async ({ page }) => {
    const parkId = 'ryokuen-higashitaya-koen';
    const park = page.locator(`[data-map-spot="${parkId}"] img`);
    const viewpoint = page.locator(`[data-scenic-viewpoint="${parkId}"]`);
    await page.goto('/f/scenic-spots?season=normal');
    await page.locator(`section[aria-labelledby="scenic-title-${parkId}"]`)
      .getByRole('button', { name: 'マップで見る' }).click();
    await expect(page).toHaveURL(new RegExp(`/s/${parkId}$`));
    await waitMapSettled(page);
    await expect(park).toHaveAttribute('src', /park\.higashitaya\.v2\.256/);
    await expect(viewpoint.getByRole('img')).toHaveAttribute('src', /scenic\.ryokuen-higashitaya-koen\.v1\.256/);
    await expect(viewpoint).toBeInViewport();
    await expect.poll(async () => (await mapState(page)).center[0]).toBeCloseTo(139.520232, 5);
    const parkBox = (await park.boundingBox())!;
    const viewBox = (await viewpoint.boundingBox())!;
    expect(viewBox.x - parkBox.x).toBeGreaterThan(38);
    const detail = page.getByRole('dialog', { name: '緑園東田谷公園の詳細' });
    await viewpoint.click();
    await expect(viewpoint).toBeVisible();
    await expect(detail.locator('.media-art img')).toHaveAttribute('src', /\/images\/scenic\//);
    await detail.getByRole('button', { name: '特集「絶景スポット」に戻る', exact: false }).click();
    await expect(viewpoint).toHaveCount(0);
    await expect(page.locator('.scenic-feature-scene')).toHaveCount(4);
    await page.goto(`/s/${parkId}?season=normal`);
    await expect(park).toHaveAttribute('src', /park\.higashitaya\.v2\.256/);
    await expect(detail.locator('.media-art img')).toHaveAttribute('src', /park\.higashitaya\.v2\.512/);
    await expect(viewpoint).toHaveCount(0);
  });

  test('T06 検索: 読み・カテゴリで見つかり、0件を案内 @core', async ({ page }) => {
    await page.goto('/list');
    const box = page.getByRole('searchbox');
    await box.fill('ぱん');
    await expect(page.locator('.spot-row').first()).toBeVisible();
    await expect(page.locator('.spot-list')).toContainText('ル・ジャルダン');
    await box.fill('zzzzzz');
    await expect(page.locator('.page-list')).toContainText('見つかりませんでした');
    await page.getByRole('button', { name: '条件をクリア' }).click();
    await expect(page.locator('.spot-row').first()).toBeVisible();
  });

  test('about: 出典・プライバシー・訂正導線 @core', async ({ page }) => {
    await page.goto('/about');
    await expect(page.locator('.page-about')).toContainText('OpenStreetMap');
    await expect(page.locator('.page-about')).toContainText('現在地');
    await page.getByRole('button', { name: '訂正・掲載のご連絡' }).click();
    await expect(page.getByRole('heading', { name: '訂正・掲載のご連絡' })).toBeVisible();
  });
});

test.describe('失敗時', () => {
  test.use({ serviceWorkers: 'block' });
  test('T11 地図タイルが取れない → 一覧で続けられる', async ({ page }) => {
    await page.route('https://tiles.openfreemap.org/**', (r) => r.abort());
    await page.goto('/');
    await expect(page.locator('.map-fallback')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: /一覧で見る/ }).click();
    await expect(page.locator('.spot-row').first()).toBeVisible();
  });
  test('T11 公開データが取れない → 再試行画面。前回の版があればそれを明示して使う', async ({ page }) => {
    await page.goto('/');
    await waitMapSettled(page);
    await page.route('**/releases/**', (r) => r.abort());
    await page.reload();
    await expect(page.locator('.stale-banner')).toContainText('前回読み込んだ情報');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByRole('button', { name: 'もう一度読み込む' })).toBeVisible();
  });
});
