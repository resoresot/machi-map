import { test, expect, type Page } from '@playwright/test';
import { expectInsideViewport, mapState, overlap, visibleImageBounds, waitMapSettled } from './helpers';

async function expectFilterListButton(page: Page, count: number) {
  const button = page.getByRole('button', { name: '絞り込み結果を一覧で見る' });
  await expect(button).toHaveText(`${count}か所を一覧で見る`);
  await expect(page.locator('.filter-banner').getByRole('button')).toHaveCount(0);
  const bounds = (await button.boundingBox())!;
  const stage = (await page.locator('.stage').boundingBox())!;
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(bounds.x + bounds.width / 2 - (stage.x + stage.width / 2))).toBeLessThan(2);
  const bottomGap = stage.y + stage.height - (bounds.y + bounds.height);
  expect(bottomGap).toBeGreaterThanOrEqual(0);
  expect(bottomGap).toBeLessThanOrEqual(64);
  for (const selector of ['.map-ctrls', '.maplibregl-ctrl-attrib']) {
    const control = page.locator(selector);
    await expect(control).toBeVisible();
    const rect = (await control.boundingBox())!;
    expect(overlap({ ...bounds, w: bounds.width, h: bounds.height }, { ...rect, w: rect.width, h: rect.height })).toBe(false);
  }
  return button;
}

test('2行の店名でも概要カードの画像と操作を一度に見られる @layout', async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 900, 'スマホの概要カードを確認');
  await page.goto('/s/kfc-ryokuentoshi');
  const sheet = page.locator('.sheet');
  const directions = sheet.getByRole('link', { name: /ここへ行く/ });
  const more = sheet.getByRole('button', { name: '詳しく見る' });
  await expect(sheet.locator('.cta-bar')).toHaveCount(0);
  await expect(sheet.getByRole('heading')).toBeInViewport({ ratio: 1 });
  await expect(sheet.locator('.media-art')).toBeInViewport({ ratio: 0.99 });
  await expect(directions).toBeInViewport({ ratio: 0.99 });
  await expect(more).toBeInViewport({ ratio: 0.99 });
  await more.click();
  await expect(sheet.locator('.cta-bar')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'お気に入りに保存', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: '保存', exact: true })).toHaveCount(0);
});

test('Duemaniの概要カードで設備・営業時間・操作を一度に見られる @layout', async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 900, 'スマホの概要カードを確認');
  await page.goto('/s/duemani');
  const sheet = page.locator('.sheet.st-peek');
  const childAmenities = sheet.getByRole('list', { name: '子連れの設備' });
  await expect(childAmenities).toBeInViewport({ ratio: 1 });
  const amenities = childAmenities.getByRole('listitem');
  await expect(amenities).toHaveText(['キッズチェア']);
  for (const amenity of await amenities.all()) await expect(amenity).toBeInViewport({ ratio: 0.99 });
  await expect(sheet.locator('.peek-hours-text')).toContainText('ランチ 11:30〜14:00');
  await expect(sheet.locator('.peek-hours-text')).toBeInViewport({ ratio: 0.99 });
  await expect(sheet.getByRole('link', { name: 'ここへ行く' })).toBeInViewport({ ratio: 0.99 });
  await expect(sheet.getByRole('button', { name: '詳しく見る' })).toBeInViewport({ ratio: 0.99 });
});

test('公園とごはんが最初に並び、一覧の「地図で見る」で公園・散歩の掲載地点を収める', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  const chips = page.getByRole('navigation', { name: 'カテゴリ' }).getByRole('button');
  await expect(chips).toHaveText(['すべて', '公園・散歩', 'ごはん', 'カフェ', 'パン', 'スイーツ', 'コンビニ', '暮らし']);
  await page.getByRole('navigation', { name: 'カテゴリ' }).getByRole('button', { name: '公園・散歩', exact: true }).click();
  await expect(page.locator('.filter-banner')).toContainText('公園・散歩・19か所');
  await page.getByRole('button', { name: '絞り込み結果を一覧で見る' }).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(page.getByRole('group', { name: 'カテゴリで絞り込み' }).getByRole('button', { name: '公園・散歩' }))
    .toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '地図で見る' }).click();
  await expect.poll(() => page.evaluate((positions) => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const canvas = map.getCanvas();
    return !map.isMoving() && map.getPitch() === 0 && positions.every((position) => {
      const { x, y } = map.project(position);
      return x > 0 && x < canvas.clientWidth && y > 0 && y < canvas.clientHeight;
    });
  }, [[139.5347981, 35.4507033], [139.5132454, 35.4332749]] as [number, number][])).toBe(true);
  const overviewZoom = (await mapState(page)).zoom;
  await page.getByRole('navigation', { name: 'カテゴリ' }).getByRole('button', { name: 'すべて' }).click();
  await expect(page.locator('.filter-banner')).toHaveCount(0);
  await waitMapSettled(page);
  expect((await mapState(page)).zoom).toBe(overviewZoom);
});

test('カテゴリタブと解除で中心・ズーム・傾き・方位が動かない @core', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  await page.evaluate(() => {
    const windowWithMap = window as unknown as { __map: import('maplibre-gl').Map; cameraMoves: number };
    const map = windowWithMap.__map;
    map.jumpTo({ center: [139.524, 35.443], zoom: 16.8, pitch: 48, bearing: 23 });
    windowWithMap.cameraMoves = 0;
    map.on('move', () => { windowWithMap.cameraMoves++; });
  });
  const camera = async () => {
    const { center, zoom, pitch, bearing } = await mapState(page);
    return { center, zoom, pitch, bearing };
  };
  const before = await camera();
  const chips = page.getByRole('navigation', { name: 'カテゴリ' });
  const bread = chips.getByRole('button', { name: 'パン', exact: true });
  await bread.click();
  await expect(bread).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.filter-banner')).toContainText('パン・5か所');
  await expect(page.getByRole('button', { name: '絞り込み結果を一覧で見る' })).toHaveText('5か所を一覧で見る');
  await waitMapSettled(page);
  expect(await camera()).toEqual(before);
  await expect(page.getByRole('button', { name: '真上から見る' })).toHaveAttribute('aria-pressed', 'false');
  await chips.getByRole('button', { name: 'すべて' }).click();
  await expect(page.locator('.filter-banner')).toHaveCount(0);
  await waitMapSettled(page);
  expect(await camera()).toEqual(before);
  expect(await page.evaluate(() => (window as unknown as { cameraMoves: number }).cameraMoves)).toBe(0);
});

test('地図操作3つと1行のクレジットが両シーズンで重ならない @layout', async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 900, 'スマホ幅の操作とクレジットを確認');
  await page.goto('/?season=normal');
  await waitMapSettled(page);
  await expect(page.locator('.top').getByRole('button', { name: /スポットをさがす|現在地を表示/ })).toHaveCount(0);
  const rect = async (selector: string) => {
    const { x, y, width, height } = (await page.locator(selector).boundingBox())!;
    return { x, y, w: width, h: height };
  };
  for (const season of ['normal', 'christmas']) {
    if (season === 'christmas') await page.getByRole('button', { name: 'クリスマスモードにする' }).click();
    await expect(page.locator('.app')).toHaveAttribute('data-season', season);
    const row = page.locator('.map-top-row');
    const buttons = row.getByRole('button');
    await expect(buttons).toHaveCount(3);
    let previousRight = 0;
    for (const [index, name] of ['現在地を表示', '真上から見る', 'このマップについて'].entries()) {
      const button = buttons.nth(index);
      await expect(button).toHaveAccessibleName(name);
      const { x, width, height } = (await button.boundingBox())!;
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
      expect(x).toBeGreaterThanOrEqual(previousRight);
      previousRight = x + width;
    }
    expect((await rect('.season-switch')).y).toBeGreaterThan((await rect('.map-top-row')).y + 43);
    const credit = page.locator('.maplibregl-ctrl-attrib');
    await expect(credit.getByRole('link')).toHaveText(['© OpenStreetMap', 'OpenMapTiles', 'OpenFreeMap', '国土地理院']);
    const scale = await rect('.maplibregl-ctrl-scale');
    const credits = await rect('.maplibregl-ctrl-attrib');
    const zoom = await rect('.map-ctrls');
    expect(credits.x).toBeGreaterThanOrEqual(scale.x + scale.w);
    expect(Math.abs((credits.y + credits.h / 2) - (scale.y + scale.h / 2))).toBeLessThan(2);
    expect(credits.x + credits.w).toBeLessThan(zoom.x);
    expect(overlap(credits, zoom)).toBe(false);
    expect(overlap(scale, zoom)).toBe(false);
  }
});

test('390×844で4本の特集タイトルをスクロールせずに読める', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/features');
  const titles = page.locator('.feature-card .feature-title');
  await expect(titles).toHaveCount(4);
  for (const title of await titles.all()) await expect(title).toBeInViewport({ ratio: 1 });
});

test('同じ場所の詳細から店舗と施設が混在する一覧に戻れる', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  await page.evaluate(() => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const center: [number, number] = [139.524512, 35.449476];
    map.jumpTo({ center, zoom: 16, pitch: 0, padding: { top: 0, left: 0, right: 0, bottom: 0 } });
  });
  await waitMapSettled(page);
  const artwork = page.locator(
    '[data-map-spot="ren-kongari-kobo"] img:visible, [data-map-spot="ren-omocha-bunko"] img:visible',
  ).last();
  await expectInsideViewport(artwork);
  const box = (await artwork.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const list = page.getByRole('dialog', { name: 'この場所のスポット', exact: true });
  await expect(list).toBeVisible();
  const candidates = await list.locator('.spot-row-main').allTextContents();
  expect(candidates.length).toBe(2);
  await expect(list.getByRole('button', { name: /おもちゃ文庫/ })).toBeVisible();
  await list.getByRole('button', { name: /こんがり工房/ }).click();
  await expect(page).toHaveURL(/\/s\/ren-kongari-kobo$/);
  await page.getByRole('button', { name: `← この場所のスポット（${candidates.length}件）に戻る`, exact: true }).click();
  await expect(list.locator('.spot-row-main')).toHaveText(candidates);
  await expect(page.locator('.sheet')).toHaveCount(0);
});

test('同じ施設の2つの絵を押し分け、絞り込み後は対象だけ選べる @core', async ({ page }) => {
  const spots = [
    { id: 'ren-kongari-kobo', name: 'こんがり工房' },
    { id: 'ren-omocha-bunko', name: 'おもちゃ文庫' },
  ];
  const picture = (id: string) => page.locator(`[data-map-spot="${id}"] .shop-artwork img`);
  const list = page.getByRole('dialog').filter({ has: page.locator('.spot-row-name') });
  const openMap = async (path: string) => {
    await page.goto(path);
    await waitMapSettled(page);
    await page.evaluate(() => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.jumpTo({ center: [139.52457, 35.44932], zoom: 14, pitch: 0, bearing: 0,
        padding: { top: 0, left: 0, right: 0, bottom: 0 } });
    });
    await waitMapSettled(page);
  };
  const center = ({ x, y, w, h }: Awaited<ReturnType<typeof visibleImageBounds>>) => ({ x: x + w / 2, y: y + h / 2 });

  for (const spot of spots) {
    await openMap('/');
    const [first, second] = await Promise.all(spots.map(({ id }) => visibleImageBounds(picture(id))));
    const a = center(first), b = center(second);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(20);
    expect(overlap(first, second)).toBe(false);
    const point = center(spot === spots[0] ? first : second);
    await page.mouse.click(point.x, point.y);
    await expect.poll(async () => {
      if (new URL(page.url()).pathname === `/s/${spot.id}`) return spot.name;
      if (await list.isVisible()) return await list.locator('.spot-row-name').first().textContent();
      return null;
    }).toBe(spot.name);
  }

  const [target, excluded] = spots;
  await openMap(`/?spots=${target.id}`);
  await expect(picture(excluded.id)).toHaveCount(0);
  const point = center(await visibleImageBounds(picture(target.id)));
  await page.mouse.click(point.x, point.y);
  await expect(page).toHaveURL(new RegExp(`/s/${target.id}$`));
  await expect(list).toHaveCount(0);
});

test('どの縮尺でも店アイコンの足元を避け、周辺には住宅が並ぶ', async ({ page }) => {
  await page.goto('/?season=normal');
  await waitMapSettled(page);
  // ryokuentoshi-placements.json の cafe-curry-hygge の手動表示位置。
  const center: [number, number] = [139.5254557, 35.4437891];
  for (const zoom of [15.5, 16, 17.4, 20]) {
    await page.evaluate(async ({ center, zoom }) => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.jumpTo({ center, zoom, pitch: 0, bearing: 0, padding: { top: 0, left: 0, right: 0, bottom: 0 } });
      await map.once('render');
    }, { center, zoom });
    await expect.poll(() => page.evaluate((center) => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      if (!map.isSourceLoaded('houses')) return null;
      const houses = map.queryRenderedFeatures({ layers: ['house-symbols'] });
      const coversShop = houses.some(({ geometry, properties }) => {
        if (geometry.type !== 'Point' || properties.v === 5) return false;
        const [x, y] = geometry.coordinates;
        return Math.hypot((x - center[0]) * 90700, (y - center[1]) * 110540) < 14;
      });
      return { houses: houses.length > 0, coversShop };
    }, center), { timeout: 20_000, message: `住宅タイルの表示をズーム ${zoom} で確認` }).toEqual({ houses: true, coversShop: false });
  }
});

test('さがす画面で子連れ設備（おむつ替え台）で絞り込み、そのまま地図に反映できる', async ({ page }) => {
  await page.goto('/list');
  const group = page.getByRole('group', { name: '子連れ設備で絞り込み' });
  const diaperBtn = group.getByRole('button', { name: /おむつ替え台/ });
  await expect(diaperBtn).toBeVisible();
  await diaperBtn.click();
  await expect(diaperBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.spot-row')).toHaveCount(5);
  await page.getByRole('button', { name: '地図で見る' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.filter-banner')).toContainText('おむつ替え台・5か所');
  await waitMapSettled(page);
  expect((await mapState(page)).zoom).toBeLessThan(14.8);
  await expect.poll(async () => (await mapState(page)).renderedSpots).toEqual(expect.arrayContaining(['kodomo-shizen-koen', 'ryokuen-higashi-koen']));
  await expect(page.locator('.bubble, .spot-tag')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'カテゴリ' }).getByRole('button', { name: 'すべて' }).click();
  await expect(page.locator('.filter-banner')).toHaveCount(0);
});

test('カテゴリ列はマップにだけ表示され、各ページはヘッダー直下から始まる @layout', async ({ page }) => {
  await page.goto('/');
  const chips = page.getByRole('navigation', { name: 'カテゴリ', exact: true });
  const header = page.locator('header.top');
  const nav = page.getByRole('navigation', { name: 'メイン' });
  await expect(chips).toBeVisible();
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(124);
  const brand = await header.locator('.brand').innerHTML();
  await expect.poll(() => nav.locator('img.nav-icon').evaluateAll((imgs) =>
    imgs.filter((img) => (img as HTMLImageElement).naturalWidth > 0).length)).toBe(5);
  for (const label of ['さがす', 'お気に入り', '特集', '子育て']) {
    await nav.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
    await expect(chips).toHaveCount(0);
    expect(await header.locator('.brand').innerHTML()).toBe(brand);
    const layer = page.locator('.page-layer');
    await expect(layer).toHaveCSS('top', page.viewportSize()!.width >= 900 ? '70px' : '66px');
    expect((await header.boundingBox())!.height).toBe(parseFloat(await layer.evaluate((el) => getComputedStyle(el).top)));
  }
  await nav.getByRole('button', { name: 'マップ', exact: true }).click();
  await expect(chips).toBeVisible();
});

test('下部の「さがす」から設備フィルターを開ける @core', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'メイン' });
  await expect(nav.getByRole('button')).toHaveText(['マップ', 'さがす', '子育て', '特集', 'お気に入り']);
  await nav.getByRole('button', { name: 'さがす' }).tap();
  await expect(page.getByRole('group', { name: '子連れ設備で絞り込み' })).toBeInViewport();
  await expect(nav.getByRole('button', { name: 'さがす' })).toHaveAttribute('aria-current', 'page');
});

test('地図の一覧ボタンでおむつ替え台の絞り込み結果を開ける @core @layout', async ({ page }) => {
  await page.goto('/list');
  const diaper = page.getByRole('group', { name: '子連れ設備で絞り込み' }).getByRole('button', { name: /おむつ替え台/ });
  await diaper.click();
  await page.getByRole('button', { name: '地図で見る' }).click();
  const banner = page.locator('.filter-banner');
  await expect(banner).toContainText('おむつ替え台・5か所');
  const bounds = (await banner.boundingBox())!;
  const controls = (await page.locator('.map-top-ctrls').boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(controls.x);
  await (await expectFilterListButton(page, 5)).click();
  await expect(page).toHaveURL(/\/list$/);
  await expect(diaper).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.spot-row')).toHaveCount(5);
});

test('暮らしの一覧から保育園・薬局・コンビニを除き、カテゴリ列に結果の絵が重ならない', async ({ page }) => {
  await page.goto('/');
  const tabs = page.getByRole('navigation', { name: 'カテゴリ', exact: true });
  await tabs.getByRole('button', { name: '暮らし' }).click();
  await expect(page.getByRole('button', { name: '絞り込みを解除' })).toHaveCount(0);
  await page.getByRole('button', { name: '絞り込み結果を一覧で見る' }).click();
  const listTabs = page.getByRole('group', { name: 'カテゴリで絞り込み' });
  await expect(listTabs.getByRole('button', { name: '暮らし' })).toHaveAttribute('aria-pressed', 'true');
  const list = page.locator('.page-list .spot-list');
  await expect(list).toContainText('緑園地域交流センター');
  await expect(list).not.toContainText(/保育園|薬局|ローソン|セブン-イレブン|ファミリーマート/);
  const tabsBottom = (await listTabs.boundingBox())!.y + (await listTabs.boundingBox())!.height;
  const firstArtwork = list.locator('img').first();
  await expect(firstArtwork).toBeVisible();
  expect((await firstArtwork.boundingBox())!.y).toBeGreaterThanOrEqual(tabsBottom);
  await listTabs.getByRole('button', { name: 'コンビニ' }).click();
  await expect(list).toContainText('ローソン 泉緑園四丁目店');
});

test('共有されたスポットだけを地図と一覧に表示する @core', async ({ page }) => {
  await page.goto('/?spots=kodomo-shizen-koen,duemani');
  const banner = page.locator('.filter-banner');
  await expect(banner).toContainText('共有されたスポット・2か所');
  await waitMapSettled(page);
  await expect.poll(() => page.evaluate(() => {
    return [...document.querySelectorAll<HTMLElement>('[data-map-spot]')].map((pin) => pin.dataset.mapSpot!).sort();
  })).toEqual(['duemani', 'kodomo-shizen-koen', 'ryokuentoshi-station']);
  const listButton = await expectFilterListButton(page, 2);
  await listButton.click();
  const list = page.getByRole('dialog', { name: '共有されたスポット' });
  await expect(listButton).toHaveCount(0);
  await expect(list.locator('.spot-row-name')).toHaveText([/こども自然公園/, /Duemani/]);
  await list.getByRole('button', { name: /Duemani/ }).click();
  await expect(listButton).toHaveCount(0);
  await page.locator('.sheet').getByRole('button', { name: '閉じる' }).click();
  await expect(page).toHaveURL(/\?spots=kodomo-shizen-koen,duemani$/);
  await expect(banner).toContainText('共有されたスポット・2か所');
  await page.goForward();
  await expect(page).toHaveURL(/\/s\/duemani$/);
  await page.goBack();
  await expect(banner).toContainText('共有されたスポット・2か所');
  await page.getByRole('navigation', { name: 'カテゴリ' }).getByRole('button', { name: 'すべて' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(banner).toHaveCount(0);
});

test('取得した現在地を一覧の距離と徒歩目安に使う @core', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 139.519836, latitude: 35.437763, accuracy: 10 });
  await page.goto('/');
  await waitMapSettled(page);
  await page.getByRole('button', { name: '現在地を表示' }).click();
  await expect(page.getByRole('img', { name: '現在地' })).toBeVisible();
  await page.getByRole('navigation', { name: 'メイン' }).getByRole('button', { name: 'さがす' }).click();
  await expect(page.locator('.list-bar')).toContainText('現在地から近い順（直線距離）');
  await expect(page.locator('.spot-row').first()).toContainText('Duemani');
  const distance = page.locator('.row-dist').first().locator('span');
  await expect(distance).toHaveText(['直線 約10m', '目安1分〜']);
  expect((await distance.nth(1).boundingBox())!.y).toBeGreaterThan((await distance.nth(0).boundingBox())!.y);
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_success, onError) => {
      onError?.({ code: 3, message: 'timeout', TIMEOUT: 3, POSITION_UNAVAILABLE: 2, PERMISSION_DENIED: 1 });
    };
  });
  await page.getByRole('button', { name: '現在地を表示' }).click();
  await expect(page.locator('.toast')).toContainText('現在地を取得できませんでした');
  await page.getByRole('navigation', { name: 'メイン' }).getByRole('button', { name: 'さがす' }).click();
  await expect(page.locator('.list-bar')).toContainText('緑園都市駅から近い順（直線距離）');
});

test('お気に入りの公開スポットだけを件数入りのリンクで共有できる @core', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'クリップボード権限の検証はChromiumで実施');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    localStorage.setItem('ryokuen:favorites:v1', JSON.stringify({ version: 1, ids: ['kodomo-shizen-koen', 'unpublished', 'duemani'] }));
    Object.defineProperty(navigator, 'share', { value: undefined });
  });
  await page.goto('/favorites');
  await page.getByRole('button', { name: 'お気に入り（2か所）を共有' }).click();
  await expect(page.locator('.toast')).toContainText('コピー');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.split('\n')[0]).toBe('緑園都市のお気に入りスポット（2か所）');
  expect(copied.split('\n').at(-1)).toBe(new URL('/?spots=kodomo-shizen-koen,duemani', page.url()).href);
  await page.getByRole('button', { name: '地図で見る' }).click();
  await expect(page.locator('.filter-banner')).toContainText('共有されたスポット・2か所');
  await page.getByRole('button', { name: '絞り込み結果を一覧で見る' }).click();
  await page.getByRole('dialog', { name: '共有されたスポット' }).getByRole('button', { name: /Duemani/ }).click();
  await page.locator('.sheet').getByRole('button', { name: '共有', exact: true }).click();
  await expect.poll(async () => {
    const spotLink = await page.evaluate(() => navigator.clipboard.readText());
    return spotLink.split('\n').at(-1);
  }).toBe(new URL('/s/duemani', page.url()).href);
});

for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
  test(`${viewport.width}×${viewport.height}で概要カードの営業時間の末尾まで読める @core`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const id of ['duemani', 'kfc-ryokuentoshi']) {
      await page.goto('/s/' + id);
      const sheet = page.locator('.sheet.st-peek');
      const hours = sheet.locator('.peek-hours-text');
      if (id === 'duemani') {
        await expect(sheet.locator('.kids-zone li')).toHaveCount(1);
        await expect(hours.locator('span')).toHaveText(['ランチ 11:30〜14:00(閉店14:30)、', 'ディナー 18:00〜20:00(閉店22:00)']);
        await expect(sheet.locator('.peek-closed')).toContainText('定休：不定休');
      }
      await expect(hours).toBeInViewport({ ratio: 1 });
      await page.evaluate(async () => { await document.fonts.ready; });
      expect(await hours.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const lines = Array.from(el.children).flatMap((part) => {
          const range = document.createRange();
          range.selectNodeContents(part);
          return Array.from(range.getClientRects());
        });
        const lineCount = new Set(lines.map((line) => line.top)).size;
        return lineCount >= 1 && lineCount <= 2
          && (el.children.length !== 2 || lineCount === 2)
          && lines.every((line) => line.right <= box.right + 1 && line.bottom <= box.bottom + 1);
      })).toBe(true);
      const contents = sheet.locator('.detail-name, .media-art, .kids-zone li, .peek-actions > *');
      for (const item of await contents.all()) await expect(item).toBeInViewport({ ratio: 0.99 });
      expect((await sheet.boundingBox())!.height).toBeLessThan(260);
    }
  });
}

test('季節表示のボタンでクリスマスモードと通常モードを切り替えられ、詳細から親子の使い回し絵が外れている @core @layout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?season=normal');
  await waitMapSettled(page);
  const app = page.locator('.app');
  await expect(app).toHaveAttribute('data-season', 'normal');
  const group = page.getByRole('group', { name: '季節表示の切替' });
  const toggle = group.getByRole('button', { name: 'クリスマスモードにする' });
  const normal = group.getByRole('button', { name: '通常モードに戻す', exact: true });
  await expect(toggle).toBeVisible();
  await expect(normal).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(normal).toHaveAttribute('aria-pressed', 'false');
  await expect(app).toHaveAttribute('data-season', 'christmas');
  await expect(page.locator('.brand-garland')).toBeVisible();
  await expect(page.locator('.snowfall')).toHaveCount(0);
  await page.goto('/');
  await expect(app).toHaveAttribute('data-season', 'christmas');
  await normal.click();
  await expect(normal).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(app).toHaveAttribute('data-season', 'normal');
  await expect(page.locator('.brand-garland')).toHaveCount(0);
  await page.reload();
  await expect(app).toHaveAttribute('data-season', 'normal');
  await page.goto('/s/duemani');
  await page.getByRole('button', { name: '詳しく見る' }).click();
  await expect(page.locator('.media-deco')).toHaveCount(0);
  await expect(page.locator('.note-cloud')).toHaveCount(0);
  await expect(page.locator('.cat-row .note-meta-pill')).toHaveText(/^駅から 約\d+m$/);
});

test('地図を回転でき、回転中はコンパスボタンで北を上にもどせる @core', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await waitMapSettled(page);
  const compass = page.getByRole('button', { name: '北を上にもどす' });
  await expect(compass).toHaveCount(0);
  const rotEnabled = await page.evaluate(() => {
    const m = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    m.jumpTo({ bearing: 95 });
    return m.dragRotate.isEnabled() && m.touchZoomRotate.isEnabled();
  });
  expect(rotEnabled).toBe(true);
  await expect(compass).toBeVisible();
  await compass.click();
  await expect.poll(async () => Math.abs((await mapState(page)).bearing)).toBeLessThan(1);
  await expect(compass).toHaveCount(0);
});

test('XYSTUSの表示中の店から、重なって隠れた別の階の店を選べる @core', async ({ page }) => {
  await page.goto('/?season=christmas');
  await waitMapSettled(page);
  await page.getByRole('button', { name: '真上から見る' }).click();
  await page.evaluate(() => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    map.jumpTo({ center: [139.52349, 35.43938], zoom: 16.1, bearing: 135, pitch: 0,
      padding: { top: 0, left: 0, right: 0, bottom: 0 } });
  });
  const visible = page.locator('[data-close-spot="keys-cafe-ryokuentoshi"]');
  const rear = page.locator('[data-map-spot="mitocha-ryokuentoshi"]');
  await expect(visible).toBeVisible();
  await expect(rear).toHaveAttribute('inert', '');
  const box = (await visible.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const options = page.getByRole('dialog', { name: 'この場所のお店', exact: true });
  await options.getByRole('button', { name: /ミトチャ/ }).click();
  await expect(page).toHaveURL(/\/s\/mitocha-ryokuentoshi$/);
  await expect(rear.locator('.shop-artwork')).toBeVisible();
});

test('3D地図で重なったアイコンが回転や拡大で復帰する @core', async ({ page }) => {
  await page.goto('/?season=normal');
  await waitMapSettled(page);
  const move = (center: [number, number], bearing: number, zoom: number, pitch: number) =>
    page.evaluate(({ center, bearing, zoom, pitch }) => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.jumpTo({ center, zoom, bearing, pitch, padding: { top: 0, left: 0, right: 0, bottom: 0 } });
    }, { center, bearing, zoom, pitch });

  // アネラは駅と同じ優先表示。通常の重なり判定は緑園大通りの2店で確認する。
  const station: [number, number] = [139.52349, 35.43938];
  const anella = page.locator('[data-map-spot="anella-cafe-ryokuentoshi"]');
  for (const bearing of [0, 45]) {
    await move(station, bearing, 17.4, 52);
    await expect(anella.locator('.shop-artwork')).toBeVisible();
    await expect(anella).not.toHaveAttribute('inert', '');
  }
  // HYGGEとrestaurant Rの手動位置を結ぶ軸は北から約25度。縮尺と傾きは固定。
  const avenue: [number, number] = [139.5254557, 35.4437891];
  const cafe = page.locator('[data-map-spot="cafe-curry-hygge"]');
  await move(avenue, 25, 17.1, 60);
  await expect(page.locator('[data-map-spot="restaurant-r"] .shop-artwork')).toBeVisible();
  await expect(cafe).toHaveAttribute('inert', '');
  await expect(cafe.locator('.shop-artwork')).toBeHidden();
  await move(avenue, 115, 17.1, 60);
  await expect(cafe.locator('.shop-artwork')).toBeVisible();
  await expect(cafe).not.toHaveAttribute('inert', '');

  const lawson = page.locator('[data-map-spot="lawson-izumi-ryokuen-4"]');
  // 現在のガストとローソンは約39m離れている。広域端で重ねてから拡大する。
  await move(station, 0, 14.5, 52);
  await expect(lawson).toHaveAttribute('inert', '');
  await expect(lawson.locator('.shop-artwork')).toBeHidden();
  await move(station, 0, 17.4, 52);
  await expect(lawson.locator('.shop-artwork')).toBeVisible();
  await expect(lawson).not.toHaveAttribute('inert', '');
});

type ShopPosition = { id: string; position: [number, number] };

async function fixedPinOffsets(page: Page, shops: ShopPosition[]) {
  return page.evaluate((entries) => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const canvas = map.getCanvas().getBoundingClientRect();
    return entries.map(({ id, position }) => {
      const pin = document.querySelector<HTMLElement>(`[data-close-spot="${id}"]`);
      if (!pin) return { error: Infinity, width: 0, name: null };
      const rect = pin.getBoundingClientRect(), point = map.project(position);
      return { error: Math.hypot(rect.x + rect.width / 2 - canvas.x - point.x, rect.y + rect.height / 2 - canvas.y - point.y),
        width: pin.offsetWidth, name: pin.getAttribute('aria-label') };
    });
  }, shops);
}

test('お店の階数はアイコンから開いた概要に表示される @core', async ({ page }) => {
  await page.goto('/s/mitocha-ryokuentoshi');
  const summary = page.locator('.sheet');
  await expect(summary.getByText('2F', { exact: true })).toBeVisible();
  await expect(page.locator('[data-close-spot="mitocha-ryokuentoshi"]')).toHaveAccessibleName('ミトチャ 緑園都市店');
});

test('緑園アーバンプラザの1Fと2Fはそれぞれの区画に固定される @core', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  await page.getByRole('button', { name: '真上から見る' }).click();
  const shops: ShopPosition[] = [
    { id: 'ootoya-yokohama-ryokuentoshi', position: [139.5236303, 35.4399458] },
    { id: 'lawson-izumi-ryokuen-4', position: [139.523797, 35.439893] },
  ];
  await page.evaluate(() => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    map.jumpTo({ center: [139.52368, 35.439918], zoom: 17.4, bearing: 0, pitch: 0,
      padding: { top: 0, left: 0, right: 0, bottom: 0 } });
  });
  await expect.poll(async () => Math.max(...(await fixedPinOffsets(page, shops)).map(({ error }) => error))).toBeLessThan(2);
  expect((await fixedPinOffsets(page, shops)).map(({ name, width }) => [name, width])).toEqual([
    ['大戸屋ごはん処 横浜緑園都市店', 44],
    ['ローソン 泉緑園四丁目店', 44],
  ]);
  await page.evaluate(() => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    map.panBy([180, 10], { duration: 0 });
  });
  await expect.poll(async () => Math.max(...(await fixedPinOffsets(page, shops)).map(({ error }) => error))).toBeLessThan(2);
});

test('保育園は園庭の絵を残してスポットアイコンを表示しない @core', async ({ page }) => {
  await page.goto('/s/ryokuen-naeba-hoikuen');
  await waitMapSettled(page);
  await expect(page.getByRole('heading', { name: '緑園なえば保育園', exact: true })).toBeVisible();
  await expect(page.locator('[data-map-spot$="-hoikuen"]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const layer = 'nursery-school-sprites';
    const id = 'deco.nursery.naeba.v1';
    if (!map.getLayer(layer)) return false;
    const drawn = map.queryRenderedFeatures({ layers: [layer] }).some(feature => feature.properties.id === id);
    const zoom = map.getZoom();
    const suffix = zoom < 17 ? ':small' : zoom < 18.75 ? ':medium' : '';
    return drawn && map.hasImage(id + suffix);
  })).toBe(true);
});

test('学校と保育園の名前タグは地図に追従し、閉じられる @core', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  await page.getByRole('button', { name: '真上から見る' }).click();
  const tag = page.locator('.facility-tag');
  for (const { center, title } of [
    { center: [139.52596168, 35.43616102], title: 'フェリス女学院大学' },
    { center: [139.52630468, 35.44433662], title: '横浜市立緑園学園' },
    { center: [139.52420622, 35.44968144], title: '柏保育園' },
  ]) {
    const point = await page.evaluate((center) => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.jumpTo({ center: center as [number, number], zoom: 18, pitch: 0, bearing: 0,
        padding: { top: 0, left: 0, right: 0, bottom: 0 } });
      const { x, y, width, height } = map.getCanvas().getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }, center);
    await page.mouse.move(point.x, point.y);
    await expect(page.locator('.maplibregl-canvas')).toHaveCSS('cursor', 'pointer');
    await page.mouse.click(point.x, point.y);
    await expect(tag).toContainText(title);
    const before = (await tag.boundingBox())!.x;
    await page.evaluate(() => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.panBy([25, 0], { duration: 0 });
    });
    await expect.poll(async () => (await tag.boundingBox())!.x - before).toBeLessThan(-20);
    await tag.getByRole('button', { name: '施設名を閉じる' }).click();
    await expect(tag).toHaveCount(0);
  }
});

test('公園アイコンにWCバッジを重ねず、詳細画面でトイレの種類が一目でわかる @core', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  await expect(page.locator('.park-toilet-badge')).toHaveCount(0);
  await page.goto('/s/ryokuen-higashi-koen');
  const sheet = page.locator('.sheet');
  await expect(sheet.locator('.peek-toilet')).toContainText('トイレは閉まっていることがあります。');
  await sheet.getByRole('button', { name: '詳しく見る' }).click();
  await expect(sheet.locator('.toilet-guide')).toContainText('トイレは閉まっていることがあります。');
  await expect(sheet.locator('.toilet-guide')).toContainText('多目的トイレ内におむつ交換台あり');
});

test('アイコンの上からドラッグしても地図が移動する @core', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  const station = page.locator('[data-close-spot="ryokuentoshi-station"]');
  await expect(station).toHaveCSS('pointer-events', 'none');
  const box = (await station.boundingBox())!;
  const before = await page.evaluate(() => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const c = map.getCenter();
    return [c.lng, c.lat];
  });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => page.evaluate(([lng, lat]) => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const c = map.getCenter();
    return Math.hypot(c.lng - lng, c.lat - lat);
  }, before)).toBeGreaterThan(0.0002);
});

test('通常のアイコンと建物に固定したアイコンは、回転しても南側が手前になる @core', async ({ page }) => {
  await page.goto('/?season=normal');
  await waitMapSettled(page);
  const ids = ['totaru-tei', 'cafe-curry-hygge', 'restaurant-r', 'patisserie-la-verdure'];
  // 2店の間は約43m。従来の倍率で順序を保ち、枠が重なる広域でも前後を実測する。
  for (const zoom of [16.1, 14.8]) for (const bearing of [0, 180]) {
    await page.evaluate(({bearing, zoom}) => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.jumpTo({ center: [139.52547, 35.4437], zoom, pitch: 0, bearing });
    }, {bearing, zoom});
    await expect.poll(() => page.locator('[data-map-spot]').evaluateAll((nodes, ids) =>
      nodes.map((node) => node.getAttribute('data-map-spot')!).filter((id) => ids.includes(id)), ids)).toEqual(ids);
    if (zoom === 14.8) {
      await expect.poll(() => page.evaluate(() => {
        const north = document.querySelector<HTMLElement>('[data-map-spot="restaurant-r"] .shop-artwork')!;
        const south = document.querySelector<HTMLElement>('[data-map-spot="patisserie-la-verdure"] .shop-artwork')!;
        const a = north.getBoundingClientRect();
        const b = south.getBoundingClientRect();
        const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
        const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
        if (left >= right || top >= bottom) return null;
        north.style.pointerEvents = south.style.pointerEvents = 'auto';
        const front = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        north.style.removeProperty('pointer-events');
        south.style.removeProperty('pointer-events');
        return front?.closest('[data-map-spot]')?.getAttribute('data-map-spot');
      })).toBe('patisserie-la-verdure');
    }
  }
});

test('緑園大通りの3店は縮尺を変えても個別の位置に留まり、それぞれタップできる @core', async ({ page }) => {
  await page.goto('/?season=christmas');
  await waitMapSettled(page);
  await page.getByRole('button', { name: '真上から見る' }).click();
  const shops: ShopPosition[] = [
    { id: 'restaurant-r', position: [139.525459, 35.443695] },
    { id: 'cafe-curry-hygge', position: [139.525472, 35.443784] },
    { id: 'totaru-tei', position: [139.525519, 35.443881] },
  ];
  for (const zoom of [16.1, 17.4]) {
    await page.evaluate((z) => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.jumpTo({ center: [139.525472, 35.443784], zoom: z, bearing: 0, pitch: 0,
        padding: { top: 0, left: 0, right: 0, bottom: 0 } });
    }, zoom);
    await expect.poll(async () => Math.max(...(await fixedPinOffsets(page, shops)).map(({ error }) => error))).toBeLessThan(2);
    const sizes = await page.locator('[data-map-spot] .shop-artwork').evaluateAll((artwork, ids) =>
      ids.map((id) => artwork.find((node) => node.closest('[data-map-spot]')?.getAttribute('data-map-spot') === id)
        ?.getBoundingClientRect().width), shops.map(({ id }) => id));
    for (const width of sizes) expect(width).toBeCloseTo(42.24, 1);
  }
  await page.evaluate(() => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    map.jumpTo({ zoom: 16.8 });
  });
  await expect.poll(async () => Math.max(...(await fixedPinOffsets(page, shops)).map(({ error }) => error))).toBeLessThan(2);
  const hygge = (await page.locator('[data-close-spot="cafe-curry-hygge"]').boundingBox())!;
  await page.mouse.click(hygge.x + hygge.width / 2, hygge.y + hygge.height / 2);
  const list = page.getByRole('dialog', { name: 'この場所のお店', exact: true });
  await expect(list.getByRole('button', { name: /Hygge/i })).toBeVisible();
  await expect(list.getByRole('button', { name: /とーたる亭/ })).toBeVisible();
  await expect(list.getByRole('button', { name: /restaurant R/i })).toBeVisible();
  await expect(list.locator('.spot-row-name')).toHaveCount(3);
  await list.getByRole('button', { name: '閉じる', exact: true }).click();

  await page.evaluate(() => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    map.jumpTo({ zoom: map.getMaxZoom() });
  });
  await expect.poll(async () => (await mapState(page)).zoom).toBe(20);
  await expect.poll(async () => Math.max(...(await fixedPinOffsets(page, shops)).map(({ error }) => error))).toBeLessThan(2);
  expect((await fixedPinOffsets(page, shops)).map(({ width }) => width)).toEqual([44, 44, 44]);
  for (const { id } of shops) {
    // Opening a different shop moves the camera. Return to the same three-shop view for each tap.
    await page.evaluate(() => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.jumpTo({ center: [139.525472, 35.443784], padding: { top: 0, left: 0, right: 0, bottom: 0 } });
    });
    await expect.poll(async () => Math.max(...(await fixedPinOffsets(page, shops)).map(({ error }) => error))).toBeLessThan(2);
    const box = (await page.locator(`[data-close-spot="${id}"]`).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(new RegExp(`/s/${id}$`));
    await page.getByRole('button', { name: '閉じる', exact: true }).click();
    await expect(page).not.toHaveURL(/\/s\//);
    await expect.poll(async () => Math.max(...(await fixedPinOffsets(page, shops)).map(({ error }) => error))).toBeLessThan(2);
  }
});

test('こども自然公園の画像は中心より下も選択できて台座がない @core', async ({ page }) => {
  await page.goto('/');
  await waitMapSettled(page);
  const park = [139.5347981, 35.4507033] as [number, number];
  await page.evaluate((center) => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    // 下端はz15.6で中心から22.2px。+23pxの実タップ位置が絵に入る倍率で検査。
    map.jumpTo({ center, zoom: 15.8, bearing: 35, pitch: 40, padding: { top: 0, left: 0, right: 0, bottom: 0 } });
  }, park);
  await expect.poll(() => page.evaluate((position) => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const { x, y } = map.project(position);
    const canvas = map.getCanvas().getBoundingClientRect();
    const art = document.querySelector<HTMLImageElement>('[data-map-spot="kodomo-shizen-koen"] img');
    const r = art?.getBoundingClientRect();
    const badge = !!(art?.naturalWidth && r && r.left < canvas.left + x && r.right > canvas.left + x &&
      r.top < canvas.top + y + 23 && r.bottom > canvas.top + y + 23);
    const pad = !!map.getLayer('spot-pads') || !!map.getLayer('spot-pads-shadow');
    return { badge, pad };
  }, park), { timeout: 20_000 }).toEqual({ badge: true, pad: false });
  const click = await page.evaluate((position) => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const { x, y } = map.project(position);
    const box = map.getCanvas().getBoundingClientRect();
    return { x: box.left + x, y: box.top + y + 23 };
  }, park);
  await page.mouse.click(click.x, click.y);
  await expect(page).toHaveURL(/\/s\/kodomo-shizen-koen$/);
  await expect(page.locator('.sel-sprite.is-centered')).toBeVisible();
  await expect.poll(() => page.evaluate((position) => {
    const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
    const { y } = map.project(position);
    const canvas = map.getCanvas().getBoundingClientRect();
    const picture = document.querySelector('.sel-sprite.is-centered')!.getBoundingClientRect();
    // Visible artwork begins at y=50 and ends at y=800 in the master.
    return Math.abs(picture.top + picture.height * (425 / 800) - (canvas.top + y));
  }, park)).toBeLessThan(2);
});

test('西の街の汽車と東の街のブランコはそれぞれ地図から開ける @core', async ({ page }) => {
  for (const place of [
    { id: 'sunstage-west-train-playground', title: '汽車ぽっぽ公園（西の街）', center: [139.5231317, 35.4415261], art: /deco\.playground\.rail/ },
    { id: 'sunstage-east-swing', title: 'ブランコ公園（東の街）', center: [139.525128, 35.44233], art: /deco\.playground\.swing/ },
  ]) {
    await page.goto('/?season=christmas');
    await waitMapSettled(page);
    await page.evaluate(({ center }) => {
      const map = (window as unknown as { __map: import('maplibre-gl').Map }).__map;
      map.jumpTo({
        center: center as [number, number], zoom: 18.4, bearing: 0, pitch: 0,
        padding: { top: 0, left: 0, right: 0, bottom: 0 },
      });
    }, place);
    const pin = page.locator(`[data-map-spot="${place.id}"]`);
    const target = pin.locator(`button[data-keyboard-spot="${place.id}"], button[data-close-spot="${place.id}"]`);
    await expect(target).toHaveCount(1);
    await expect.poll(() => target.evaluate((button: HTMLButtonElement) => button.tabIndex)).toBe(0);
    const image = pin.locator('.shop-artwork img');
    await expect(image).toHaveAttribute('src', place.art);
    await expect(image).toHaveAttribute('src', /\.christmas\./);
    const box = await visibleImageBounds(image);
    await page.mouse.click(box.x + box.w / 2, box.y + box.h / 2);
    await expect(page).toHaveURL(new RegExp(`/s/${place.id}$`));
    await expect(page.locator('.sheet').getByRole('heading')).toHaveText(place.title);
    await expect(page.locator('.media-art img')).toHaveAttribute('src', place.art);
    await expect(page.locator('.media-art img')).toHaveAttribute('src', /\.christmas\./);
  }
});
