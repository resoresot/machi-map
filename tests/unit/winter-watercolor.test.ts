import { createExpression } from '@maplibre/maplibre-gl-style-spec';
import type { ExpressionSpecification, Map } from 'maplibre-gl';
import { expect, it } from 'vitest';
import { houseIcon } from '../../apps/web/src/map/houses';
import { landmarkBuildingIcon } from '../../apps/web/src/map/landmark-buildings';
import { nurseryDisplayIcon } from '../../apps/web/src/map/parking-cars';
import { loadSpotImages } from '../../apps/web/src/map/spot-images';
import * as art from '../../apps/web/src/map/watercolor';

const renderedId = (expression: ExpressionSpecification, properties: object, zoom: number) => {
  const result = createExpression(expression, 'test');
  if (result.result === 'error') throw Error(JSON.stringify(result.value));
  return String(result.value.evaluate({ zoom }, { type: 1, properties }));
};

it('uses each bundled watercolor in both seasons across all sprite resolutions', () => {
  const map = { hasImage: () => true } as Map;
  for (const season of ['normal', 'christmas'] as const) {
    const home = houseIcon(map, season);
    const landmark = landmarkBuildingIcon(map, season);
    for (const zoom of [14.5, 16.46, 18, 20]) {
      const ids = [
        ...[21, 22, 23].map(v => renderedId(home, { v }, zoom)),
        ...[0, 1, 2, 3].map(variant => renderedId(home, { v: 5, variant }, zoom)),
        ...['gardens-court-ryokuentoshi', 'bonheur-ryokuen'].map(slug =>
          renderedId(landmark, { assetId: 'building.' + slug + '.v1' }, zoom)),
        ...Array.from({ length: 12 }, (_, i) => renderedId(home, { v: 9 + i }, zoom)),
      ];
      expect(new Set(ids).size).toBe(21);
      ids.forEach((id, i) => {
        const suffix = season === 'christmas' ? '-winter' : '';
        expect(art.watercolorUrl(art.spriteAssetId(id))).toMatch(
          new RegExp('/' + String(i + 1).padStart(2, '0') + suffix + '\\.webp$'),
        );
      });
    }
  }
});

it('uses winter IDs at cold start even with old normal art in the style', () => {
  const map = { hasImage: (id: string) => !id.includes('.christmas') } as Map;
  for (const [i, name] of ['redtile', 'brick'].entries()) {
    const id = renderedId(houseIcon(map, 'christmas'), { v: 6 + i }, 20);
    expect(id).toBe('deco.house.' + name + '.v1.christmas');
    expect(art.watercolorUrl(id)).toContain('/' + (22 + i) + '-winter.webp');
    expect(art.watercolorAssetIds('christmas')).toContain(id);
    expect(art.watercolorUrl('deco.house.' + name + '.v1')).toBeUndefined();
  }
  expect(renderedId(houseIcon(map, 'christmas'), { v: 5, variant: 2 }, 20)).toBe(
    'deco.mansion.lshape.v1.christmas',
  );
  expect(renderedId(landmarkBuildingIcon(map, 'christmas'), {
    assetId: 'building.bonheur-ryokuen.v1',
  }, 20)).toBe('building.bonheur-ryokuen.v1.christmas');
});

it('keeps the displayed set complete while loading and follows the latest request', () => {
  const loaded = new Set<string>();
  const hasImage = (id: string) => loaded.has(id);
  for (const id of art.watercolorAssetIds('normal')) loaded.add(id);
  const winter = art.watercolorAssetIds('christmas');
  for (const id of winter.slice(1)) loaded.add(id);
  expect(art.displayedWatercolorSeason(hasImage, 'christmas', 'normal')).toBe('normal');
  expect(art.displayedWatercolorSeason(hasImage, 'normal', 'normal')).toBe('normal');
  loaded.add(winter[0]);
  expect(art.displayedWatercolorSeason(hasImage, 'normal', 'normal')).toBe('normal');
  expect(art.displayedWatercolorSeason(hasImage, 'christmas', 'normal')).toBe('christmas');
  expect(art.displayedWatercolorSeason(hasImage, 'normal', 'christmas')).toBe('normal');
  loaded.clear(); // A fresh style starts with its requested artwork.
  expect(art.displayedWatercolorSeason(hasImage, 'christmas', 'normal')).toBe('christmas');
});

it('queues one request per image for a style and ignores completion from a disposed queue', async () => {
  const id = 'deco.mansion.lshape.v1.christmas';
  const loaded = new Set<string>();
  const finish: (() => void)[] = [];
  const refreshed: string[] = [];
  const loader = (style: number) => loadSpotImages([], [], (asset) => new Promise<void>((resolve) => {
    finish.push(() => {
      if (style === 2) loaded.add(asset);
      resolve();
    });
  }), asset => loaded.has(asset), asset => refreshed.push(asset), art.watercolorAssetIds('christmas'));
  const first = loader(1);
  first.missing(art.spriteAssetId(id + ':small'));
  first.missing(art.spriteAssetId(id + ':medium'));
  expect(finish).toHaveLength(1);
  first.dispose();
  const second = loader(2);
  second.missing(art.spriteAssetId(id + ':overview'));
  expect(finish).toHaveLength(2);
  finish[0]();
  await Promise.resolve();
  expect(refreshed).toEqual([]);
  finish[1]();
  await Promise.resolve();
  expect(refreshed).toEqual([id]);
  second.missing(id);
  expect(finish).toHaveLength(2);
  second.dispose();
});

it('selects the 128 px Shogakukan sprite at the reproduction zoom', () => {
  const map = { hasImage: () => true } as Map;
  const id = 'deco.nursery.shogakukan.v1';
  const icon = nurseryDisplayIcon(map);
  expect(renderedId(icon, { id }, Math.floor(16.46))).toBe(id + ':128');
  expect(renderedId(icon, { id }, 16.46)).toBe(id + ':128');
  expect(renderedId(icon, { id: 'deco.nursery.naeba.v1' }, 16)).toBe('deco.nursery.naeba.v1:small');
});

it('loads the two main facades locally and never borrows another nursery on failure', () => {
  const naeba = 'deco.nursery.naeba.v1';
  const kashiwa = 'deco.nursery.kashiwa.v1';
  const partial = nurseryDisplayIcon({ hasImage: (id: string) => id === naeba } as Map);
  for (const zoom of [16, 17, 20]) {
    expect(renderedId(partial, { id: kashiwa }, zoom)).not.toContain(naeba);
    expect(renderedId(partial, { id: 'deco.nursery.naeba-baby.v1' }, zoom)).not.toContain(naeba);
  }
  for (const name of ['naeba', 'kashiwa']) {
    expect(art.watercolorUrl('deco.nursery.' + name + '.v1')).toContain(name + '.svg');
  }
  expect(art.watercolorUrl('deco.nursery.naeba-baby.v1')).toBeUndefined();
});

it.each(['naeba', 'kashiwa'])('rasterizes the actual %s facade on transparent paper at sprite sizes', async name => {
  const { default: sharp } = await import('sharp');
  const svg = sharp('apps/web/src/map/watercolor/' + name + '.svg');
  for (const width of [40, 160, 528]) {
    const { data, info } = await svg.clone().resize(width).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0);
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) painted++;
    expect(painted / (info.width * info.height)).toBeGreaterThan(0.45);
  }
});

it('keeps four half-buried tires and a yellow bench below the Kashiwa facade', async () => {
  const { default: sharp } = await import('sharp');
  const { data, info } = await sharp('apps/web/src/map/watercolor/kashiwa.svg')
    .resize(300).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(info.height).toBeGreaterThan(180);
  // Count distinct dark arches across the soil, excluding their shadows.
  const arches = Array.from({ length: 105 }, (_, i) => {
    for (let y = 157; y <= 169; y++) {
      const p = (y * 300 + 46 + i) * 4;
      if (data[p] < 130 && data[p + 3] > 180) return 'x';
    }
    return ' ';
  }).join('').match(/x+/g);
  expect(arches).toHaveLength(4);
  let yellow = 0;
  for (let y = 156; y < 190; y++) for (let x = 160; x < 240; x++) {
    const p = (y * 300 + x) * 4;
    if (data[p] > 210 && data[p + 1] > 155 && data[p + 2] < 105 && data[p + 3] > 180) yellow++;
  }
  expect(yellow).toBeGreaterThan(120);
});
