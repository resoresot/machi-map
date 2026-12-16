import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it, vi } from 'vitest';
import type { Release } from '@machi/domain';
import { ICON_BOUNDS, spriteBounds } from '../../apps/web/src/map/bubbles';
import ordinaryBySpot from '../../apps/web/src/lib/shop-art/ordinary-by-spot.json';
import { GROUPS } from '../../apps/web/src/lib/catalog';
import { categoryIconUrl, seasonalArtwork, spotArtwork, spotMapArtwork } from '../../apps/web/src/lib/assets';

// Only the file inventory is synthetic. Exercise both public resolvers.
vi.mock('../../apps/web/src/lib/shop-art-files', async () => {
  const names = [
    'public.pikkoro.v1.christmas', 'public.toys.v1.christmas',
    'shop.food.yo.v3.christmas', 'shop.food.yo.v4.christmas',
    'shop.cafe.v4.christmas', 'a-cafe-ryokuen.christmas',
    'shop.restaurant-r.v1.normal', 'shop.restaurant-r.v1.christmas',
    'shop.cafe.v4.normal', 'ryokuentoshi-station.christmas',
  ];
  const files = names.flatMap(name => [name + '.webp', name + '@256.webp']);
  const { GROUPS } = await import('../../apps/web/src/lib/catalog');
  for (const { icon } of GROUPS) {
    if (icon) files.push(icon + '.christmas@icon.webp');
  }
  files.push('keys-cafe-ryokuentoshi.christmas.webp');
  return { shopArtFiles: Object.fromEntries(files.map(file => ['./shop-art/' + file, '/' + file])) };
});

const json = (path: string) => JSON.parse(readFileSync('apps/web/public/' + path, 'utf8'));
const release: Release = json(json('releases/current.json').snapshotPath);
const find = (id: string) => release.spots.find(s => s.id === id)!;

it('replaces only Pikkoro winter artwork in both views when the release has that edition', () => {
  const spot = find('pikkoro-hiroba');
  const id = 'public.pikkoro.v1.christmas';
  expect(spotMapArtwork(release, spot, 'christmas')).toMatchObject({
    id, url: '/' + id + '@256.webp', url2x: '/' + id + '@256.webp',
  });
  expect(spotArtwork(release, spot, 'christmas')?.detailUrl).toBe('/' + id + '.webp');
  const legacy = { ...release, assets: release.assets.filter(a => a.id !== id) };
  const toys = find('ren-omocha-bunko');
  for (const resolve of [spotMapArtwork, spotArtwork]) {
    expect(resolve(release, spot, 'normal')).toEqual(seasonalArtwork(release, spot.mapAssetId, 'normal'));
    expect(resolve(legacy, spot, 'christmas')).toEqual(seasonalArtwork(legacy, spot.mapAssetId, 'normal'));
    expect(resolve(release, toys, 'christmas')).toEqual(seasonalArtwork(release, 'public.toys.v1', 'christmas'));
  }
});

it('keeps legacy PNG geometry for cached IDs and missing paintings', async () => {
  const spot = find('cafe-curry-hygge');
  const asset = spotMapArtwork(release, spot, 'christmas')!;
  expect(asset.id).toBe('shop.hygge.soup-curry.v1.christmas');
  expect(asset.layoutAssetId).toBeUndefined();
  for (const id of [asset.id, 'public.pikkoro.v1.christmas']) {
    const { data, info: { width, height } } = await sharp(`assets/public/sprites/${id}.png`)
      .ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
    let left = width, top = height, right = 0, bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!data[y * width + x]) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    }
    expect(ICON_BOUNDS[id]).toEqual([width, height, left, top, right, bottom]);
  }
});

vi.mock('../../apps/web/src/lib/shop-art/winter-bounds.json', () => ({ default: {
  'shop.food.yo.v3.christmas': [512, 512, 40, 27, 477, 512],
  'a-cafe-ryokuen.christmas': [512, 512, 50, 30, 462, 490],
  'public.pikkoro.v1.christmas': [512, 512, 36, 160, 476, 512],
  'shop.hygge.soup-curry.v1.christmas': [512, 512, 36, 120, 484, 512],
} }));

it('uses the selected WebP bounds independently of the release ID', () => {
  for (const [id, width, height] of [
    ['gusto-ryokuentoshi', 437, 485], ['a-cafe-ryokuen', 412, 460], ['pikkoro-hiroba', 440, 352],
  ] as const) {
    const spot = find(id);
    const asset = spotMapArtwork(release, spot, 'christmas')!;
    expect(asset.id).toBe(spot.mapAssetId + '.christmas');
    expect(asset.layoutAssetId).toBe('shop-art' + asset.detailUrl.replace(/\.webp$/, ''));
    expect(spotMapArtwork(release, spot, 'normal')!.layoutAssetId).toBeUndefined();
    const box = spriteBounds({ id, category: spot.category, assetId: asset.layoutAssetId, spriteScale: 1, x: 0, y: 0 }, 512);
    expect([box.w, box.h]).toEqual([width, height]);
  }
});

it('uses the ordinary Gusto hamburger as winter source while keeping seasonal bounds', () => {
  const spot = find('gusto-ryokuentoshi');
  expect(spotMapArtwork(release, spot, 'christmas')).toMatchObject({
    id: 'shop.food.yo.v4.christmas', url2x: '/shop.food.yo.v3.christmas@256.webp',
  });
  expect(spotArtwork(release, spot, 'christmas')?.detailUrl).toBe('/shop.food.yo.v3.christmas.webp');
});

it('prefers a complete spot pair only for its original artwork and shares the rest', () => {
  const cafe = find('a-cafe-ryokuen');
  expect(spotMapArtwork(release, cafe, 'christmas')?.url2x).toBe('/a-cafe-ryokuen.christmas@256.webp');
  expect(spotArtwork(release, cafe, 'christmas')?.detailUrl).toBe('/a-cafe-ryokuen.christmas.webp');
  for (const id of ['keys-cafe-ryokuentoshi', 'sazaby-ryokuentoshi']) {
    expect(spotMapArtwork(release, find(id), 'christmas')?.url2x).toBe('/shop.cafe.v4.christmas@256.webp');
    expect(spotArtwork(release, find(id), 'christmas')?.detailUrl).toBe('/shop.cafe.v4.christmas.webp');
  }
  const changed = { ...cafe, mapAssetId: 'shop.restaurant-r.v1' };
  expect(spotArtwork(release, changed, 'christmas')?.detailUrl).toBe('/shop.restaurant-r.v1.christmas.webp');
  expect(spotArtwork(release, cafe, 'normal')?.detailUrl).toContain('cafe.v4.512');
});

it('restores the new facade in both views and never falls back to old seasonal shop art', () => {
  const spot = find('restaurant-r');
  for (const mode of ['normal', 'christmas', 'normal'] as const) {
    const stem = '/shop.restaurant-r.v1.' + mode;
    expect(spotMapArtwork(release, spot, mode)).toMatchObject({
      url: stem + '@256.webp', url2x: stem + '@256.webp', iconUrl: stem + '@256.webp',
    });
    expect(spotArtwork(release, spot, mode)?.detailUrl).toBe(stem + '.webp');
  }
  const hygge = find('cafe-curry-hygge');
  expect(spotArtwork(release, hygge, 'christmas')?.detailUrl).toBe(spotArtwork(release, hygge, 'normal')?.detailUrl);
});

it('keeps the existing map IDs for all shops and binds overrides to the resolved normal ID', () => {
  const shops = release.spots.filter(spot => spot.mapAssetId.startsWith('shop.'));
  expect(shops).toHaveLength(46);
  for (const spot of shops) {
    const normal = spotMapArtwork(release, spot, 'normal')!;
    expect(normal.id).toBe(spot.id === 'gusto-ryokuentoshi' ? 'shop.food.yo.v3' : spot.mapAssetId);
    expect(ordinaryBySpot).toHaveProperty(spot.id, normal.id);
    const winter = spotMapArtwork(release, spot, 'christmas')!;
    expect(winter.id).toBe(spot.mapAssetId + '.christmas');
    expect(spotArtwork(release, spot, 'christmas')?.detailUrl).toBe(winter.detailUrl);
    expect(spotMapArtwork(release, spot, 'normal')).toEqual(normal);
  }
});

it('leaves non-shop seasons and scenic detail rules intact', () => {
  const station = find('ryokuentoshi-station');
  const park = find('ryokuen-higashitaya-koen');
  for (const mode of ['normal', 'christmas'] as const) {
    expect(spotMapArtwork(release, station, mode)).toEqual(seasonalArtwork(release, station.mapAssetId, mode));
    expect(spotArtwork(release, park, mode)).toEqual(seasonalArtwork(release, park.mapAssetId, mode));
    expect(spotArtwork(release, park, mode, true)?.detailUrl).toBe('/images/scenic/ryokuen-higashitaya-koen.webp');
  }
});

it('switches all six shop chips to dedicated winter icons and back', () => {
  const shops = GROUPS.map(g => g.icon).filter((id): id is string => !!id?.startsWith('shop.'));
  expect(shops).toHaveLength(6);
  for (const id of shops) {
    const normal = release.assets.find(a => a.id === id)!;
    expect(categoryIconUrl(release, id, 'christmas'), id).toBe('/' + id + '.christmas@icon.webp');
    expect(categoryIconUrl(release, id, 'normal')).toBe(normal.iconUrl ?? normal.url);
  }
});

it('keeps legacy category icons, removed categories and park artwork release-driven', () => {
  const cafe = release.assets.find(a => a.id === 'shop.cafe.v4')!;
  const v3 = { ...cafe, id: 'shop.cafe.v3', iconUrl: '/legacy.webp' };
  const winter = { ...cafe, id: 'shop.cafe.xmas.v1', iconUrl: '/legacy-winter.webp' };
  const old = { ...release, assets: [v3, winter] };
  expect(categoryIconUrl(old, cafe.id, 'normal')).toBe('/legacy.webp');
  expect(categoryIconUrl(old, cafe.id, 'christmas')).toBe('/legacy-winter.webp');
  expect(categoryIconUrl({ ...release, assets: [] }, cafe.id, 'christmas')).toBeUndefined();
  const park = seasonalArtwork(release, 'park.play.v1', 'christmas')!;
  expect(categoryIconUrl(release, 'park.play.v1', 'christmas')).toBe(park.iconUrl ?? park.url);
});
