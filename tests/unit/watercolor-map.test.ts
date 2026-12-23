import { watercolorAssetIds, watercolorUrl } from '../../apps/web/src/map/watercolor';
import { mansionPoints } from '../../apps/web/src/map/mansion-points';
import { readFileSync } from 'node:fs';
import { createExpression, createPropertyExpression, latest, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { ExpressionSpecification, Map } from 'maplibre-gl';
import { expect, it } from 'vitest';
import * as houses from '../../apps/web/src/map/houses';
import * as landmarks from '../../apps/web/src/map/landmark-buildings';
import * as scenery from '../../apps/web/src/map/parking-cars';

const map = { hasImage: () => true } as Map;
function evaluate(expr: ExpressionSpecification, properties: Record<string, unknown>, zoom = 20) {
  const result = createExpression(expr, 'test');
  if (result.result === 'error') throw Error(JSON.stringify(result.value));
  return result.value.evaluate({ zoom }, { type: 1, properties });
}

it('keeps the Gardens footprint clear of the northern road and bounds the square Bonheur', () => {
  const building = (name: string) => landmarks.LANDMARK_BUILDING_FEATURES.features.find(f => f.properties.name === name)!.properties;
  const gardens = building('ガーデンズコート緑園都市');
  expect(gardens.w).toBe(62);
  expect(building('ボヌール緑園').w).toBeLessThanOrEqual(34);
  const offset = createPropertyExpression(landmarks.LANDMARK_OFFSET, 'icon-offset', latest.layout_symbol['icon-offset']);
  if (offset.result === 'error') throw Error(JSON.stringify(offset.value));
  const shift = (properties: typeof gardens) => offset.value.evaluate({ zoom: 17 }, { type: 1, properties });
  const down = shift(gardens)[1] * gardens.w / 64;
  expect(down).toBeCloseTo(18);
  // 08.webp is 400 × 285. Leave a margin before the road ~28 m north.
  expect(gardens.w * 285 / 400 - down).toBeLessThan(27);
  expect(shift(building('相鉄ライフ緑園都市'))).toEqual([0, 0]);
});

it('maps the real tile vocabulary to both sets of local paint', () => {
  const icon = houses.houseIcon(map, 'normal');
  for (const [v, n] of [[0, 1], [21, 1], [22, 2], [23, 3], ...Array.from({ length: 12 }, (_, i) => [9 + i, 10 + i])]) {
    expect(watercolorUrl(evaluate(icon, { v }))).toContain('/' + String(n).padStart(2, '0') + '.webp');
    expect(watercolorUrl(evaluate(houses.houseIcon(map, 'christmas'), { v }))).toContain('/' + String(n).padStart(2, '0') + '-winter.webp');
  }
  expect(watercolorUrl('building.gardens-court-ryokuentoshi.v1')).toContain('/08.webp');
  expect(watercolorUrl('building.bonheur-ryokuen.v1')).toContain('/09.webp');
});

it('separates adjacent v5 homes without tile ids or input order dependence', () => {
  const data = JSON.parse(readFileSync('apps/web/public/data/houses.geojson', 'utf8'));
  const points = mansionPoints(data);
  expect(points).toHaveLength(453);
  expect(mansionPoints({ ...data, features: data.features.reverse() })).toEqual(points);
  const icon = houses.houseIcon(map, 'normal');
  const urls = points.map(([, , w, variant]) => watercolorUrl(evaluate(icon, { v: 5, w, variant })));
  expect(new Set(urls.map(url => url?.slice(-7)))).toEqual(new Set(['04.webp','05.webp','06.webp','07.webp']));
  let duplicates = 0;
  points.forEach(([x,y], i) => points.slice(0,i).forEach(([a,b], j) => {
    if (Math.hypot((x-a)*90700,(y-b)*110540) < 25 && urls[i] === urls[j]) duplicates++;
  }));
  expect(duplicates).toBe(0);
});

it('softens oversized houses and filters fine nursery lines before close zoom', () => {
  expect(evaluate(houses.HOUSE_ICON_SIZE, {v:14,w:20.95}, 16)*64).toBeLessThan(houses.houseSpritePx(18));
  // The tallest house (15.webp, v=14) also has the widest surveyed footprint.
  expect(evaluate(houses.HOUSE_ICON_SIZE, {v:14,w:20.95}, 16)*64*235/192).toBeLessThan(houses.houseSpritePx(18));
  expect(evaluate(houses.HOUSE_ICON_OPACITY, {v:5}, 18)).toBeLessThan(0.95);
  const id = 'deco.nursery.shogakukan.v1';
  const icon = scenery.nurseryDisplayIcon(map);
  expect(evaluate(icon, {id}, 15.9)).toBe(id + ':small');
  expect(evaluate(icon, {id}, 16)).toBe(id + ':128');
  expect(evaluate(icon, {id}, 18)).toBe(id + ':medium');
  expect(evaluate(icon, {id}, 20)).toBe(id);
});

it('draws each apartment only in the dedicated layer, with four festive facades and a filtered mid zoom', () => {
  const layer = scenery.mansionFeatures([[139.52,35.44,12,0],[139.53,35.44,13,1],[139.54,35.44,13,2],[139.55,35.44,12,3]]);
  const filter = houses.detachedHouseFilter([]) as ExpressionSpecification;
  expect(evaluate(filter, { v: 5 })).toBe(false);
  expect(evaluate(filter, { v: 6 })).toBe(true);
  const winter = houses.houseIcon(map, 'christmas');
  const normal = houses.houseIcon(map, 'normal');
  const ids = layer.features.map(({properties}) => evaluate(winter, properties));
  expect(new Set(ids).size).toBe(4);
  for (const id of ids) expect(id).toContain('.christmas');
  for (const {properties} of layer.features) {
    const id = evaluate(normal, properties);
    expect(id).not.toContain('.christmas');
    expect(evaluate(normal, properties, 18)).toBe(id + ':medium');
  }
});

it('keeps the fine lines of smaller station buildings filtered longer than those of Gardens', () => {
  const icon = landmarks.landmarkBuildingIcon(map);
  const small = 'building.loggia.v1';
  const gardens = 'building.gardens-court-ryokuentoshi.v1';
  expect(evaluate(icon, {assetId:small}, 15)).toBe(small + ':small');
  expect(evaluate(icon, {assetId:small}, 16)).toBe(small + ':medium');
  expect(evaluate(icon, {assetId:small}, 17.5)).toBe(small + ':medium');
  expect(evaluate(icon, {assetId:gardens}, 17.5)).toBe(gardens);
  expect(evaluate(icon, {assetId:small}, 20)).toBe(small);
});

it('uses valid MapLibre symbol expressions before and after artwork loads', () => {
  for (const loaded of [false, true]) {
    const images = { hasImage: () => loaded } as Map;
    const base = JSON.parse(readFileSync('apps/web/public/style/ryokuen.json', 'utf8'));
    base.sources.pictures = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
    for (const [id, image] of [
      ['houses', houses.houseIcon(images, 'normal')],
      ['winter', houses.houseIcon(images, 'christmas')],
      ['nurseries', scenery.nurseryDisplayIcon(images)],
      ['landmarks', landmarks.landmarkBuildingIcon(images)],
    ]) {
      base.layers.push({ id: 'test-' + id, type: 'symbol', source: 'pictures',
        layout: { 'icon-image': image, 'icon-size': houses.HOUSE_ICON_SIZE, 'icon-offset': landmarks.LANDMARK_OFFSET },
        paint: { 'icon-opacity': houses.HOUSE_ICON_OPACITY } });
    }
    expect(validateStyleMin(base)).toEqual([]);
  }
});

it('fits the west station facades at their surveyed anchors in both seasons', () => {
  const [left, middle, right] = ['PRADO', 'AMNIS', 'G・F'].map(name =>
    landmarks.LANDMARK_BUILDING_FEATURES.features.find(f => f.properties.name === name)!);
  expect([left, middle, right].map(f => f.geometry.coordinates.map(x => +x.toFixed(8)))).toEqual([
    [139.52070865, 35.43905755], [139.5210815, 35.43903885], [139.521326, 35.4390352],
  ]);
  expect(left.properties.w).toBe(32);
  expect(right.properties.w).toBeGreaterThanOrEqual(19);
  expect(right.properties.w).toBeLessThanOrEqual(21);
  expect(middle.properties.w).toBeGreaterThanOrEqual(29);
  expect(middle.properties.w).toBeLessThanOrEqual(31);
  for (const season of ['normal', 'christmas'] as const) {
    const icon = landmarks.landmarkBuildingIcon(map, season);
    const id = evaluate(icon, middle.properties);
    expect(watercolorUrl(id)).toContain('amnis.svg');
    // Tile layout uses the integer bucket zoom, including at a camera zoom of 16.98.
    expect(evaluate(icon, middle.properties, 15)).toBe(id + ':small');
    expect(evaluate(icon, left.properties, Math.floor(16.98))).toBe(left.properties.assetId + ':medium');
    expect(evaluate(icon, middle.properties, Math.floor(16.98))).toBe(id + ':medium');
    expect(evaluate(icon, middle.properties, 17)).toBe(id + ':medium');
  }
});

it('uses the new LOGGIA artwork at its surveyed anchor in both seasons', () => {
  const loggia = landmarks.LANDMARK_BUILDING_FEATURES.features.find(f => f.properties.name === 'LOGGIA')!;
  expect(loggia.geometry.coordinates.map(x => +x.toFixed(8))).toEqual([139.5241007, 35.439167]);
  expect(loggia.properties.w).toBeGreaterThanOrEqual(16);
  expect(loggia.properties.w).toBeLessThanOrEqual(16.6);
  for (const season of ['normal', 'christmas'] as const) {
    const id = evaluate(landmarks.landmarkBuildingIcon(map, season), loggia.properties);
    expect(watercolorAssetIds(season)).toContain(id);
    expect(watercolorUrl(id)).toContain('loggia.svg');
  }
});

it.each(['normal', 'christmas'] as const)('matches resolution across both station rows at zoom 16 in %s', season => {
  const icon = landmarks.landmarkBuildingIcon(map, season);
  const rows = ['prado', 'amnis', 'gf', 'obelisk-loggia-middle', 'loggia', 'ryokuen-east-loggia-south'];
  const cuts = (zoom: number) => rows.map(slug => {
    const assetId = 'building.' + slug + '.v1';
    return evaluate(icon, { assetId }, zoom).replace(assetId, '');
  });
  // Layout uses the integer tile zoom even at the upper end of the camera range.
  expect(cuts(Math.floor(16.98))).toEqual(rows.map(() => ':medium'));
  expect(cuts(16.98)).toEqual(rows.map(() => ':medium'));
  expect(cuts(15)).toEqual([':medium', ':small', ':small', ':small', ':small', ':small']);
  expect(cuts(17)).toEqual(rows.map(() => ':medium'));
  expect(cuts(18)).toEqual(['', '', ':medium', ':medium', ':medium', '']);
  expect(cuts(19)).toEqual(rows.map(() => ''));
});
