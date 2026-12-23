import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { expression } from '@maplibre/maplibre-gl-style-spec';
import { normalizeForSearch, PublicSpot, Spot } from '../../packages/domain/src/index';
import { formatWalkingDistance } from '../../apps/web/src/lib/geo';
import { parse } from '../../apps/web/src/lib/router-parse';
import { seasonalAssetId } from '../../apps/web/src/lib/season';
import { directionsUrl, safeHttpUrl, telHref } from '../../apps/web/src/lib/routing';
import { fitSpritePadding, iconScale, ICON_BOUNDS, mapSpotName, spriteBounds, spriteCssPx, spriteSize } from '../../apps/web/src/map/bubbles';
import * as scenery from '../../apps/web/src/map/scenery';
import { BUILDINGS_LAYER_ID } from '../../apps/web/src/map/buildings-layer';
import { bindSpotInteractions } from '../../apps/web/src/map/spot-interactions';

describe('search normalisation', () => {
  it('folds katakana, width and spaces', () => {
    expect(normalizeForSearch('パン ベーカリー')).toBe(normalizeForSearch('ぱんべーかりー'));
    expect(normalizeForSearch('ＫＥＹ’Ｓ　ＣＡＦÉ')).toContain('key');
  });
});

describe('schemas', () => {
  const base = { id: 'x', name: 'n', kana: null, category: 'cafe', tags: [], position: [139.52, 35.44], positionPrecision: 'building', entrance: null, address: null, phone: null,
    officialUrl: null, hours: null, hoursCheckedAt: null, businessState: 'operating', shortNote: null, tagline: null, description: null, amenities: [], mapAssetId: 'a', assetIsGeneric: true,
    priority: 1, minZoom: 15, updatedAt: '2026-12-01', checkedAt: null, sources: [] };
  it('rejects javascript: urls and far-away coordinates', () => {
    expect(PublicSpot.safeParse(base).success).toBe(true);
    expect(PublicSpot.safeParse({ ...base, officialUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(PublicSpot.safeParse({ ...base, position: [0, 0] }).success).toBe(false);
  });
  it('public amenities cannot carry "unknown" (unknown is never shown as no)', () => {
    expect(PublicSpot.safeParse({ ...base, amenities: [{ key: 'stroller', value: 'unknown', note: null, checkedAt: null, source: 'x' }] }).success).toBe(false);
  });
  it('spot ids are url-safe', () => { expect(Spot.shape.id.safeParse('a b').success).toBe(false); });
});

describe('router', () => {
  it('parses up to ten course IDs, deduplicates, and rejects malformed links', () => {
    expect(parse('/', '?spots=duemani,kodomo-shizen-koen,duemani')).toMatchObject({
      name: 'map', courseIds: ['duemani', 'kodomo-shizen-koen'],
    });
    expect(parse('/', '?spots=a,b,c,d,e,f,g,h,i,j,k')).toMatchObject({
      courseIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'],
    });
    expect(parse('/', '?spots=duemani,bad%20id')).not.toHaveProperty('courseIds');
    expect(parse('/s/duemani', '?spots=duemani')).not.toHaveProperty('courseIds');
  });

  it('parses deep links and rejects odd ids', () => {
    expect(parse('/s/patisserie-la-verdure', '')).toEqual({ name: 'map', spotId: 'patisserie-la-verdure', featureId: null });
    expect(parse('/f/oyatsu', '')).toEqual({ name: 'feature', id: 'oyatsu' });
    expect(parse('/s/<script>', '').name).toBe('map');
    expect((parse('/s/<script>', '') as { spotId: string | null }).spotId ?? null).toBe(null);
    expect(parse('/', '?feature=park-erabi')).toEqual({ name: 'map', spotId: null, featureId: 'park-erabi' });
    expect(parse('/report', '?spot=../../x')).toEqual({ name: 'report', spotId: null });
  });
});

describe('walking estimate', () => {
  it('rounds up at 4 km/h with a minimum of one minute and marks straight-line basis', () => {
    expect(formatWalkingDistance(0)).toEqual({ distance: '直線 約10m', walking: '目安1分〜' });
    expect(formatWalkingDistance(134)).toEqual({ distance: '直線 約130m', walking: '目安3分〜' });
    expect(formatWalkingDistance(150)).toEqual({ distance: '直線 約150m', walking: '目安3分〜' });
  });
});

describe('external links', () => {
  it('directions use the walking Google Maps URL without origin', () => {
    const u = new URL(directionsUrl({ position: [139.5218816, 35.4394435], entrance: null } as never));
    expect(u.origin + u.pathname).toBe('https://www.google.com/maps/dir/');
    expect(u.searchParams.get('destination')).toBe('35.439444,139.521882');
    expect(u.searchParams.get('travelmode')).toBe('walking');
    expect(u.searchParams.has('origin')).toBe(false);
  });
  it('only http(s) official urls and plausible phone numbers', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBe(null);
    expect(safeHttpUrl('https://verdure.co.jp/')).toBe('https://verdure.co.jp/');
    expect(telHref('045-813-0000')).toBe('tel:0458130000');
    expect(telHref('call me')).toBe(null);
  });
});

describe('December map artwork', () => {
  const readJson = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));

  it.each([
    ['sake-to-itasoba-tomoshibi', 'shop.food.soba.v1'],
    ['banana-koen', 'park.banana.v1'],
    ['ryokuen-inaridani-koen', 'park.inaridani.v2'],
    ['ryokuen-higashitaya-koen', 'park.higashitaya.v2'],
    ['inaridani-tree-lined-street', 'scenic.inaridani-tree-lined-street.v1'],
    ['shiki-north-entrance', 'scenic.shiki-north-entrance.v1'],
    ['shiki-train-plaza', 'scenic.shiki-train-plaza.v1'],
    ['kodomo-shizen-koen', 'park.kodomo.wide.v1'],
  ])('assigns %s its published artwork', (spotId, id) => {
    expect(readJson('data/assign.json').sprite[spotId]).toBe(id);
    expect(readJson(`data/spots/${spotId}.json`).spot.mapAssetId).toBe(id);
  });

  it.each(['cafe', 'cake', 'bakery'])('maps the object-only %s icon to its Christmas edition', (kind) => {
    const id = `shop.${kind}.v4`;
    expect(seasonalAssetId(id, 'normal')).toBe(id);
    expect(seasonalAssetId(id, 'christmas')).toBe(`${id}.christmas`);
  });

  it('uses surveyed front-row houses for the red roofs near Ryokuen Koyasudani Park', () => {
    const houses = readJson('apps/web/public/data/houses.geojson').features as {
      properties: { v: number; lod?: string; osm?: number }; geometry: { coordinates: [number, number] };
    }[];
    const front = [908084377, 908084296, 908084294, 908084289, 908084286, 908084283,
      908084378, 908084306, 908084303, 908084301, 908084278, 907776013, 907776010];
    const redRoofs = houses.filter(({ properties }) => properties.v === 6 || properties.v === 7);
    for (const lod of ['detail', 'medium', 'coarse']) {
      const row = redRoofs.filter(({ properties }) => properties.lod === lod);
      expect(row.map(({ properties }) => properties.osm).sort(), lod).toEqual(front.slice().sort());
      for (const { geometry: { coordinates: [lon] } } of row) {
        expect(Math.abs(lon - 139.51868) * 90700).toBeLessThan(18);
      }
    }
    const detail = new Map(redRoofs.filter(({ properties }) => properties.lod === 'detail')
      .map(({ properties, geometry }) => [properties.osm, geometry.coordinates]));
    for (const { properties, geometry } of redRoofs) {
      expect(geometry.coordinates).toEqual(detail.get(properties.osm));
    }
  });

  it('ships a paper-coloured base with a single OSM credit and both tile credits', () => {
    const style = readJson('apps/web/public/style/ryokuen.json');
    expect(style.layers.find(({ id }: { id: string }) => id === 'ground').paint['background-color']).toBe('#F7F4EC');
    const credit = style.sources.openmaptiles.attribution;
    expect(credit.match(/OpenStreetMap/g)).toHaveLength(1);
    expect(credit).toContain('https://www.openstreetmap.org/copyright');
    expect([...credit.matchAll(/<a [^>]+>([^<]+)<\/a>/g)].map((match) => match[1])).toEqual([
      '© OpenStreetMap', 'OpenMapTiles', 'OpenFreeMap', '国土地理院',
    ]);
    for (const url of ['https://www.openmaptiles.org/', 'https://openfreemap.org', 'https://maps.gsi.go.jp/development/ichiran.html']) {
      expect(credit).toContain(`href="${url}"`);
    }
  });

  it('keeps street-tree crowns within their ground scale and prepares their close-zoom raster', () => {
    const size = expression.createExpression(scenery.sceneryIconSize(scenery.STREET_TREE_SCALE), 'icon-size');
    expect(size.result).toBe('success');
    if (size.result !== 'success') throw Error('invalid scenery scale');
    for (const s of [0.6, 1, 1.2]) {
      const feature = { type: 1, properties: { s } };
      // The 76px visible crown occupies about 6.4m at the local map scale.
      expect(38 * Number(size.value.evaluate({ zoom: 16.2 }, feature))).toBeCloseTo(7.555 * s);
      for (const zoom of [15.2, 17.25, 19]) {
        const width = Number(size.value.evaluate({ zoom }, feature));
        expect(Number(size.value.evaluate({ zoom: zoom + 1 }, feature))).toBeCloseTo(2 * width);
      }
      const scaleAt18 = Number(size.value.evaluate({ zoom: 18 }, feature));
      const raster = scenery.sceneryRasterSize(128, 128, 2, scaleAt18);
      const cssWidth = 64 * scaleAt18;
      expect(raster.width).toBe(Math.round(2 * cssWidth));
      expect(raster.height).toBe(raster.width);
      expect(raster.width / raster.pixelRatio * scaleAt18).toBeCloseTo(cssWidth);
    }
  });

  it('preserves the approved Sun Stage artwork catalog', () => {
    const ids = [...Array.from({ length: 6 }, (_, i) => `deco.sunstage.w${i + 1}.v1`),
      ...Array.from({ length: 11 }, (_, i) => `deco.sunstage.e${i + 1}.v1`)].sort();
    const catalog = readJson('assets/source/sprites.json').filter(({ id }: { id: string }) => id.startsWith('deco.sunstage.'));
    expect(catalog.map(({ id }: { id: string }) => id).sort()).toEqual(ids);
    const approvals = readJson('assets/source/approved.json');
    for (const id of ids) expect(approvals[id]).toBe('2026-12-04');
    expect(approvals['deco.sunstage.v1']).toBeUndefined();
  });

  it('keeps 3D scenery out of the spot hit test and pointer handlers', () => {
    const canvas = { style: { cursor: '' } };
    type EventHandler = (event: { point: { x: number; y: number } }) => void;
    const events = new Map<string, EventHandler>();
    const map = {
      getCanvas: () => canvas,
      isMoving: () => false,
      on(event: string, layerOrHandler: string | EventHandler, handler?: EventHandler) {
        if (typeof layerOrHandler === 'function') events.set(event, layerOrHandler);
        else if (handler) events.set(`${event}:${layerOrHandler}`, handler);
      },
    };
    const selected: (string | null)[] = [];
    let artwork = [{ id: 'banana-koen', x: 60, y: 70, w: 80, h: 60 }];
    bindSpotInteractions(map as never, () => ({ onSelect: (id) => selected.push(id), artwork }));
    const event = { point: { x: 100, y: 100 } };
    events.get('click')?.(event);
    artwork = [];
    events.get('click')?.(event);
    artwork = [{ id: 'kodomo-shizen-koen', x: 60, y: 70, w: 80, h: 60 }];
    events.get('click')?.({ point: { x: 101, y: 126 } });
    events.get('click')?.({ point: { x: 101, y: 149 } });
    expect(selected).toEqual(['banana-koen', null, 'kodomo-shizen-koen', null]);
    expect(events.has(`mouseenter:${BUILDINGS_LAYER_ID}`)).toBe(false);
    events.get('mousemove')?.(event);
    expect(canvas.style.cursor).toBe('pointer');
    events.get('mousemove')?.({ point: { x: 101, y: 149 } });
    expect(canvas.style.cursor).toBe('');
    events.get('mousemove')?.(event);
    events.get('mouseout')?.(event);
    expect(canvas.style.cursor).toBe('');
  });

  it('retains smaller scenery between Sun Stage buildings', () => {
    let betweenBlocks = 0;
    for (const source of ['houses', 'greenery']) {
      const features = readJson(`apps/web/public/data/${source}.geojson`).features;
      betweenBlocks += features.filter(({ geometry: { coordinates: [x, y] } }: { geometry: { coordinates: number[] } }) =>
        x > 139.5231 && x < 139.5263 && y > 35.4398 && y < 35.44199).length;
    }
    expect(betweenBlocks).toBeGreaterThan(0);
    expect(readJson('apps/web/public/data/greenery.geojson').features.length).toBeLessThan(1300);
  });
});

describe('bubble layout', () => {

  const spritePath = (assetId: string) => new URL(`../../assets/public/sprites/${assetId}.png`, import.meta.url);
  const pendingBuild = new Set(['park.kodomo.wide.v1', 'shop.duemani.v1', 'shop.restaurant-r.v1', 'landmark.station.train.v1']);
  const measuredArtwork = Object.keys(ICON_BOUNDS).filter((id) => !pendingBuild.has(id) || existsSync(spritePath(id)));
  for (const id of pendingBuild) {
    if (!existsSync(spritePath(id))) it.skip(`checks the built PNG alpha bounds of ${id}`, () => {});
  }
  it.each(measuredArtwork)('uses the PNG alpha bounds of %s at both ends of the zoom-size ramp', async (assetId) => {
    const path = spritePath(assetId);
    const { data, info } = await sharp(fileURLToPath(path)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    let left = width, top = height, right = 0, bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!data[(y * width + x) * channels + channels - 1]) continue;
        left = Math.min(left, x); right = Math.max(right, x + 1);
        top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
      }
    }
    const scale = 1.3;
    const spot = { id: assetId, assetId, name: 'スポット', note: 'ひとこと', category: 'park', priority: 30, x: 195, y: 240, spriteScale: scale };
    for (const zoom of [14.8, 15.6]) {
      const spritePx = spriteCssPx(zoom);
      const px = spritePx * scale / 512;
      const picture = spriteBounds(spot, spritePx);
      expect(picture.x).toBeCloseTo(spot.x + (left - width / 2) * px);
      expect(picture.y).toBeCloseTo(spot.y - (height - top) * px);
      expect(picture.w).toBeCloseTo((right - left) * px);
      expect(picture.h).toBeCloseTo((bottom - top) * px);
      expect(spriteSize(assetId, scale, spritePx)).toEqual({ w: width * px, h: height * px });
    }
  });

  it('keeps an illustrated size at overview zooms', () => {
    expect(spriteCssPx(11.5)).toBeGreaterThan(20);
    expect(spriteCssPx(14)).toBeGreaterThan(spriteCssPx(11.5));
    expect(spriteCssPx(14)).toBeLessThan(spriteCssPx(15.6));
  });

  it('scales the painted width and height of a shop with zoom up to a comfortable cap', () => {
    const shop = { id: 'torisho-ryokuentoshi', assetId: 'shop.food.yakitori.v1', category: 'food', x: 0, y: 0 };
    const at155 = spriteBounds(shop, spriteCssPx(15.5));
    const at165 = spriteBounds(shop, spriteCssPx(16.5));
    const at18 = spriteBounds(shop, spriteCssPx(18));
    const at19 = spriteBounds(shop, spriteCssPx(19));
    expect(at155.w).toBeGreaterThan(0);
    expect(at165.w / at155.w).toBeCloseTo(2, 5);
    expect(at18.w).toBeGreaterThan(at165.w);
    expect(at19.w).toEqual(at18.w);
  });

  it('doubles the park’s CSS size per zoom level below its full-size stop', () => {
    expect(spriteCssPx(15.1, 'park.kodomo.wide.v1') / spriteCssPx(14.1, 'park.kodomo.wide.v1')).toBeCloseTo(2);
  });

  it.each([13.95, 15.4])('fits a wide park below the controls near zoom %s', (initialZoom) => {
    const park = { id: 'kodomo-shizen-koen', assetId: 'park.kodomo.wide.v1', name: 'こども自然公園', note: 'おむつ替え台あり', category: 'park', priority: 85 };
    const width = 390, height = 664;
    const controls = { x: 240, y: 0, w: 150, h: 92 };
    const fitZoom = ({ left, right }: { left: number; right: number }) =>
      initialZoom + Math.log2((width - left - right) / (width - 100));
    const padding = fitSpritePadding([park], { top: controls.h, right: 0, bottom: 120 }, fitZoom);
    const zoom = fitZoom(padding);
    const spritePx = spriteCssPx(zoom);
    const spriteScale = iconScale(park.id, park.category, park.assetId, zoom);
    const spot = { ...park, x: width - padding.right, y: padding.top, spriteScale };
    const picture = spriteBounds(spot, spritePx);
    expect(picture.x + picture.w).toBeLessThan(width);
    expect(picture.y).toBeGreaterThan(controls.h);
    const southernPicture = spriteBounds({ ...spot, y: height - padding.bottom }, spritePx);
    expect(southernPicture.y + southernPicture.h).toBeLessThan(height - 120);
  });

  it('centres the wide park on the map point while ordinary shop pictures stay bottom anchored', () => {
    const park = { id: 'kodomo-shizen-koen', assetId: 'park.kodomo.wide.v1', category: 'park', x: 195, y: 330 };
    const picture = spriteBounds(park, 64);
    expect(picture.y + picture.h / 2).toBeCloseTo(park.y);
    expect(picture.y + picture.h).toBeGreaterThan(park.y + 45);
    const shop = spriteBounds({ ...park, id: 'shop', category: 'food', assetId: 'shop.food.yo.v4' }, 64);
    expect(shop.y + shop.h).toBe(330);
  });

  it.each([
    ['ren-omocha-bunko', 'おもちゃ文庫（サポートセンター連）', 'おもちゃ文庫'],
    ['ren-kongari-kobo', 'こんがり工房（サポートセンター連）', 'こんがり工房'],
  ])('uses the short map label for %s', (id, name, label) => {
    expect(mapSpotName(id, name)).toBe(label);
  });

  it('preserves the familiar nickname for details', () => {
    expect(mapSpotName('ryokuen-shinmeidani-koen', '緑園神明谷公園')).toBe('緑園神明谷公園（ヘビ公園）');
  });
});
