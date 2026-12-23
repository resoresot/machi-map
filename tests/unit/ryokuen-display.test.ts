import { afterEach, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { createPropertyExpression, latest } from '@maplibre/maplibre-gl-style-spec';
import { loadRelease } from '../../apps/web/src/lib/release';
import { spotArtwork } from '../../apps/web/src/lib/assets';
import snapshotRows from '../../apps/web/src/lib/ryokuentoshi-placements.json';
import { buildingSpotAnchors } from '../../apps/web/src/map/spot-anchors';
import { bubbleImage, ICON_BOUNDS, iconScale, spriteBounds, spriteCssPx } from '../../apps/web/src/map/bubbles';
import { renOffsets, hiddenSpotIds } from '../../apps/web/src/map/spot-collisions';
import { bindSpotInteractions } from '../../apps/web/src/map/spot-interactions';
import { LANDMARK_BUILDING_FEATURES, LANDMARK_OFFSET } from '../../apps/web/src/map/landmark-buildings';
import { PLANT_SIZE } from '../../apps/web/src/map/sunstage-entrance';

const file = (path: string) => readFileSync('apps/web/public/' + path, 'utf8');
const manifest = JSON.parse(file('releases/current.json'));
const raw = file(manifest.snapshotPath);
const release = JSON.parse(raw);
afterEach(() => vi.unstubAllGlobals());

it('restores all manual anchors on static preview, prefers live rows including empty, and retains them offline', async () => {
  const storage = new Map();
  vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) });
  let api = () => new Response('preview', { headers: { 'Content-Type': 'text/html' } });
  let offline = false;
  vi.stubGlobal('fetch', async (path: string) => {
    if (offline) throw Error('offline');
    if (path.includes('/api/')) return api();
    return path.endsWith('current.json') ? Response.json(manifest) : new Response(raw);
  });
  const rows = async () => (await loadRelease('')).release.iconPlacements!;
  const snapshot = await rows();
  expect(snapshot).toHaveLength(32);
  expect(snapshot).toEqual(snapshotRows);
  expect(snapshot).toContainEqual({ id: 'banana-koen', lon: 139.5234334, lat: 35.4422582, level: 0 });
  const anchors = buildingSpotAnchors(release.spots, {}, snapshot);
  for (const row of snapshot) expect(anchors.get(row.id)?.position).toEqual([row.lon, row.lat]);
  for (const live of [[snapshot[3]], []]) {
    api = () => Response.json(live);
    expect(await rows()).toEqual(live);
    api = () => new Response('html');
    expect(await rows()).toEqual(live);
    offline = true;
    expect(await rows()).toEqual(live);
    offline = false;
  }
});

it('retains valid API rows and falls back only when a nonempty response has no valid rows', async () => {
  const storage = new Map();
  vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) });
  const invalid = { ...snapshotRows[0], level: 9 };
  let live: unknown = [invalid];
  vi.stubGlobal('fetch', async (path: string) => {
    if (path.includes('/api/')) return Response.json(live);
    return path.endsWith('current.json') ? Response.json(manifest) : new Response(raw);
  });
  const rows = async () => (await loadRelease('')).release.iconPlacements;
  expect(await rows()).toEqual(snapshotRows);
  const valid = snapshotRows.slice(1, 3);
  live = [valid[0], invalid, valid[1]];
  expect(await rows()).toEqual(valid);
  live = [invalid];
  expect(await rows()).toEqual(valid);
  live = [];
  expect(await rows()).toEqual([]);
  live = [invalid];
  expect(await rows()).toEqual([]);
});

it('never supplies Ryokuen defaults or cached rows to another region', async () => {
  const other = { ...release, region: { ...release.region, id: 'another' } };
  vi.stubGlobal('localStorage', { getItem: (key: string) => key.endsWith(':placements:ryokuentoshi')
    ? '[{"id":"banana-koen","lon":139.5,"lat":35.4,"level":0}]' : JSON.stringify(other) });
  vi.stubGlobal('fetch', async () => { throw Error('offline'); });
  expect((await loadRelease('')).release.iconPlacements).toEqual([]);
});

async function paintedBounds(asset: NonNullable<ReturnType<typeof spotArtwork>>, minAlpha: number) {
  const path = asset.url2x.includes('/shop-art/') ? 'apps/web/src/lib/shop-art/' + asset.url2x.split('/').pop()
    : asset.id === 'shop.food.yo.v3' ? 'assets/public/sprites/shop.food.yo.v3@256.webp'
    : 'apps/web/public' + release.assets.find(a => a.id === asset.id).url2x;
  const { data, info: { width, height } } = await sharp(path).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
  let l = width, t = height, r = 0, b = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[y * width + x] >= minAlpha) {
    l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1);
  }
  return { width, height, l, t, r, b };
}

it('keeps the visible centre of each delivered bubble within one CSS pixel at maximum normal size', async () => {
  const seen = new Set<string>();
  for (const spot of release.spots) for (const season of ['normal', 'christmas'] as const) {
    if (['station','park','walk'].includes(spot.category)) continue;
    const asset = spotArtwork(release, spot, season)!;
    // Multiple spot paintings can share a single bounds ID.
    const key = asset.id + ':' + asset.url2x;
    if (seen.has(key)) continue;
    seen.add(key);
    const { width, height, l, t, r, b } = await paintedBounds(asset, 1);
    const {dx,dy,scale} = bubbleImage(asset.layoutAssetId ?? asset.id);
    expect(Math.abs(dx + scale*(l+r)/2/width - .5)*56,asset.id).toBeLessThan(1);
    expect(Math.abs(dy + scale*(t+b)/2/height - .4775)*56,asset.id).toBeLessThan(1);
  }
});

it('keeps the visible winter paintings comparable to normal at 56px for all 47 pins', async () => {
  const spots = release.spots.filter(s => s.mapAssetId.startsWith('shop.') || s.id === 'pikkoro-hiroba');
  expect(spots).toHaveLength(47);
  for (const spot of spots) {
    const size = async (season: 'normal' | 'christmas') => {
      const asset = spotArtwork(release, spot, season)!;
      const assetId = asset.layoutAssetId ?? asset.id;
      // Exclude faint edges from the visual comparison, as in the 56px review.
      const { width, height, l, t, r, b } = await paintedBounds(asset, 33);
      const px = 56 * iconScale(spot.id, spot.category, assetId) * bubbleImage(assetId).scale;
      return px * Math.sqrt((r - l) * (b - t) / (width * height));
    };
    const ratio = await size('christmas') / await size('normal');
    expect.soft(ratio, spot.id).toBeGreaterThanOrEqual(.90);
    expect.soft(ratio, spot.id).toBeLessThanOrEqual(1.10);
  }
});

it('uses hamburger art only for Gusto and keeps the winter illustration', () => {
  const spot = release.spots.find(s => s.id === 'gusto-ryokuentoshi');
  expect(spotArtwork(release, spot, 'normal')?.id).toBe('shop.food.yo.v3');
  expect(spotArtwork(release, spot, 'christmas')?.id).toBe('shop.food.yo.v4.christmas');
  expect(spotArtwork(release, { ...spot, id: 'other' }, 'normal')?.id).toBe('shop.food.yo.v4');
});

it('centres the visible image in the SVG body and uses the same transformed hit box', () => {
  for (const [assetId, [w,h,l,t,r,b]] of Object.entries(ICON_BOUNDS)) {
    const { dx, dy, scale } = bubbleImage(assetId);
    const bounds = spriteBounds({ id: 'test', category: 'food', assetId, x: w/2, y: h, bubble: true }, 512);
    const factor = 512 * bounds.w / (r-l) / scale;
    expect(dx + scale*(l+r)/2/w).toBeCloseTo(.5);
    expect(dy + scale*(t+b)/2/h).toBeCloseTo(.4775);
    expect(bounds.x + bounds.w/2).toBeCloseTo(w/2);
    expect(bounds.y + bounds.h/2).toBeCloseTo(h - .5225*h*factor/512);
  }
});

it('separates only overlapping Ren pins in screen space and picks both directly', () => {
  for (const zoom of [16.32, 17.5, 19]) for (const pitch of [0, 32]) for (const season of ['normal','christmas']) {
    const px = spriteCssPx(zoom);
    const k = 1.03 * 2 ** (zoom - 16);
    const canvases = ['ren-omocha-bunko','ren-kongari-kobo'].map(id => {
      const row = snapshotRows.find(s => s.id === id)!;
      const x = (row.lon - 139.52455)*90700*k;
      const y = (35.4493 - row.lat)*110540*k*Math.cos(pitch*Math.PI/180);
      return { id, x: x-px/2, y: y-px/2, w:px, h:px };
    });
    const frame = canvases.map(({id,x,y}) => {
      const asset = spotArtwork(release,release.spots.find(s=>s.id===id),season);
      const assetId = asset?.layoutAssetId ?? asset?.id;
      return spriteBounds({ id, assetId, category:'food', centered:true, bubble:true, x:x+px/2, y:y+px/2 }, px);
    });
    const offsets = renOffsets(canvases);
    if (zoom === 19) expect(offsets.size).toBe(0);
    const artwork = frame.map(a=>({...a,x:a.x+(offsets.get(a.id)?.x??0),y:a.y+(offsets.get(a.id)?.y??0)}));
    expect(hiddenSpotIds(artwork,null).size).toBe(0);
    const [a,b] = artwork;
    expect(a.y+a.h <= b.y || b.x+b.w <= a.x).toBe(true);
    const onSelect = vi.fn();
    const pick = bindSpotInteractions({on:vi.fn()} as never,()=>({artwork,onSelect,onSelectMany:vi.fn()}));
    for (const p of artwork) {
      pick(p.x+p.w/2,p.y+p.h/2,p.id);
      expect(onSelect).toHaveBeenLastCalledWith(p.id,{direct:true});
    }
  }
});

it('keeps narrow station buildings legible and caps the flower beds', () => {
  for (const name of ['PRADO','グリーンヒルズOGAWA']) {
    expect(LANDMARK_BUILDING_FEATURES.features.find(f=>f.properties.name===name)!.properties.w).toBeGreaterThanOrEqual(32);
  }
  const result = createPropertyExpression(PLANT_SIZE, 'layout.icon-size', latest.layout_symbol['icon-size']);
  if (result.result === 'error') throw Error(JSON.stringify(result.value));
  const size = (zoom: number) => 84 * result.value.evaluate({ zoom }, { type: 1, properties: { art: 'flowers', scale: 0.5 } });
  expect(size(16.32)).toBeGreaterThanOrEqual(24);
  expect(size(19)).toBeGreaterThanOrEqual(size(16.32));
  expect(size(22)).toBeLessThanOrEqual(72);
});

async function stationArtworkProfiles(names: string[]) {
  const offset = createPropertyExpression(LANDMARK_OFFSET, 'icon-offset', latest.layout_symbol['icon-offset']);
  if (offset.result === 'error') throw Error(JSON.stringify(offset.value));
  const metres = 111320 * Math.cos(35.44 * Math.PI / 180);
  return Promise.all(names.map(async name => {
    const { geometry, properties } = LANDMARK_BUILDING_FEATURES.features.find(f => f.properties.name === name)!;
    const path = ['AMNIS', 'LOGGIA'].includes(name) ? `apps/web/src/map/watercolor/${name.toLowerCase()}.svg`
      : 'apps/web/public' + release.assets.find(a => a.id === properties.assetId).detailUrl;
    const { data, info: { width, height } } = await sharp(path).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
    const rows: number[][] = [];
    for (let y = 0; y < height; y++) {
      const row = data.subarray(y * width, (y + 1) * width);
      const start = row.findIndex(a => a > 24);
      if (start >= 0) rows.push([start, row.findLastIndex(a => a > 24) + 1]);
    }
    const min = Math.min(...rows.map(r => r[0]));
    const max = Math.max(...rows.map(r => r[1]));
    const scale = properties.w / (max - min);
    const [dx, dy] = offset.value.evaluate({ zoom: 18 }, { type: 1, properties });
    const x = geometry.coordinates[0] * metres + properties.w * dx / 64;
    const bottom = geometry.coordinates[1] * 111320 - properties.w * dy / 64;
    rows.reverse();
    return { bottom, height: rows.length * scale, edge(h: number, side: number) {
      const row = rows[Math.floor((h - bottom) / scale)];
      return row && x + (row[side] - (min + max) / 2) * scale;
    } };
  }));
}

it('leaves daylight on both sides of AMNIS after alpha trimming at north-up', async () => {
  const profiles = await stationArtworkProfiles(['PRADO', 'AMNIS', 'G・F']);
  expect(profiles[1].height).toBeGreaterThanOrEqual(18);
  expect(profiles[1].height).toBeLessThanOrEqual(20);
  for (const i of [0, 1]) {
    const left = profiles[i], right = profiles[i + 1];
    let gap = Infinity;
    for (let h = Math.max(left.bottom, right.bottom); h < Math.min(left.bottom + left.height, right.bottom + right.height); h += .02) {
      gap = Math.min(gap, right.edge(h, 0) - left.edge(h, 1));
    }
    expect(gap).toBeGreaterThanOrEqual(1);
    expect(gap).toBeLessThanOrEqual(4);
  }
});

it('keeps the east station facades detached in the north-up view', async () => {
  const [left, loggia, south] = await stationArtworkProfiles([
    'OBERISKとLOGGIAの間の建物', 'LOGGIA', 'LOGGIA南側の集合住宅',
  ]);
  expect(loggia.height).toBeGreaterThanOrEqual(18);
  expect(loggia.height).toBeLessThanOrEqual(21);
  const horizontalClearance = (a: typeof loggia, b: typeof loggia) => {
    let gap = Infinity;
    for (let y = Math.max(a.bottom, b.bottom); y < Math.min(a.bottom + a.height, b.bottom + b.height); y += .02) {
      const [left, right] = (a.edge(y, 0) ?? Infinity) < (b.edge(y, 0) ?? Infinity) ? [a, b] : [b, a];
      const separation = (right.edge(y, 0) ?? Infinity) - (left.edge(y, 1) ?? -Infinity);
      gap = Math.min(gap, separation);
    }
    return gap;
  };
  expect(horizontalClearance(left, loggia)).toBeGreaterThanOrEqual(.4);
  expect(horizontalClearance(loggia, south)).toBeGreaterThanOrEqual(.4);
});
