import { createExpression, createPropertyExpression, latest } from '@maplibre/maplibre-gl-style-spec';
import type { ExpressionSpecification } from 'maplibre-gl';
import { expect, it } from 'vitest';
import { detachedHouseFilter, houseSpritePx, HOUSE_ICON_SIZE } from '../../apps/web/src/map/houses';

const lng = 139.5204;
const lat = 35.441;
const point = (east: number, north = 0): [number, number] =>
  [lng + east / 90700, lat + north / 110540];
const z = 17;
const extent = 8192;
const mercator = (x: number, y: number) => [
  (x + 180) / 360 * 2 ** z,
  (1 - Math.asinh(Math.tan(y * Math.PI / 180)) / Math.PI) / 2 * 2 ** z,
];
const [cx, cy] = mercator(lng, lat).map(Math.floor);

it('clears only detached houses within about 12 m of the drawn mansions', () => {
  // Enough points to exercise the spatial split, including an overlapping pair.
  const mansions = [point(0), point(3), ...Array.from({ length: 22 }, (_, i) => point(80 + i * 40))];
  const result = createExpression(detachedHouseFilter([point(0, 55)], mansions) as ExpressionSpecification, 'layers[0].filter');
  if (result.result === 'error') throw new Error(JSON.stringify(result.value));
  const eligible = (east: number, north: number, v: number) => {
    const [x, y] = mercator(...point(east, north));
    return result.value.evaluateWithoutErrorHandling({ zoom: 17.3 }, {
      type: 1, properties: { v },
      geometry: [[{ x: Math.round((x - cx) * extent), y: Math.round((y - cy) * extent) }]],
    }, {}, { z, x: cx, y: cy });
  };
  expect(eligible(10, 0, 9)).toBe(false);
  expect(eligible(3, 4, 14)).toBe(false);
  expect(eligible(-11.4, 0, 9)).toBe(false);
  expect(eligible(-13, 0, 9)).toBe(true);
  expect(eligible(0, 15, 9)).toBe(true);
  expect(eligible(10, 0, 6)).toBe(true);
  expect(eligible(10, 0, 7)).toBe(true);
  expect(eligible(0, 67.5, 6)).toBe(false);
  expect(eligible(0, 70, 7)).toBe(true);
  expect(eligible(0, 80, 5)).toBe(false);
  expect(eligible(240 + 11, 0, 9)).toBe(false);
});

it('keeps the three narrow plots southeast of Kashiwa at the 10 m floor and ramps up to 12% at 11 m', () => {
  const result = createPropertyExpression(HOUSE_ICON_SIZE, 'icon-size', latest.layout_symbol['icon-size']);
  if (result.result === 'error') throw new Error(JSON.stringify(result.value));
  for (const [w, base] of [[9.45, 10], [9.06, 10], [9.46, 10], [10, 10], [10.5, 11.16], [11, 12.32]]) {
    for (const [v, factor] of [[6, 1], [9, 0.85], [14, 0.85 * 0.86]]) {
      const pixels = 64 * result.value.evaluate({ zoom: 16.32 }, { type: 1, properties: { v, w } });
      expect(pixels, `w=${w}, v=${v}`).toBeCloseTo(houseSpritePx(base * factor, 16.32));
    }
  }
});

it('keeps roadside and apartment scales and limits the tallest roof', () => {
  const result = createPropertyExpression(HOUSE_ICON_SIZE, 'icon-size', latest.layout_symbol['icon-size']);
  if (result.result === 'error') throw new Error(JSON.stringify(result.value));
  for (const zoom of [15.5, 17.3, 19]) {
    const width = (v: number, w: number) => 64 * result.value.evaluate({ zoom }, { type: 1, properties: { v, w } });
    expect(width(6, 13)).toBeCloseTo(houseSpritePx(14.56, zoom));
    expect(width(7, 13)).toBeCloseTo(houseSpritePx(14.56, zoom));
    expect(width(5, 13)).toBeCloseTo(houseSpritePx(13 * 0.85, zoom));
    expect(width(9, 25)).toBeLessThan(houseSpritePx(18.15 * 0.85, zoom));
    expect(width(14, 21) * 237 / 192).toBeLessThan(houseSpritePx(16, zoom));
  }
});

it('clears all five parking rows including west-side houses whose anchors sit south of the cars', async () => {
  const { PARKING_CARS } = await import('../../apps/web/src/map/parking-cars');
  const { addResidentialHouseLayer } = await import('../../apps/web/src/map/watercolor');
  const { readFileSync } = await import('node:fs');
  const cars = PARKING_CARS.features.map(f => f.geometry.coordinates);
  expect(cars).toHaveLength(18);
  expect([...new Set(cars.map(c => c.join(',')))]).toHaveLength(18);
  expect(cars.slice(7,10)).toEqual([[139.5202625,35.4390779],[139.5202625,35.4390123],[139.5202625,35.4389468]]);
  let filter!: ExpressionSpecification;
  addResidentialHouseLayer({
    hasImage: () => true, addSource() {},
    addLayer(layer: { filter: ExpressionSpecification }) { filter = layer.filter; },
  } as unknown as import('maplibre-gl').Map, [], 'normal', {}, '', () => {});
  const result = createExpression(filter, 'layers[0].filter');
  if (result.result === 'error') throw new Error(JSON.stringify(result.value));
  const visible = (lon: number, lat: number, v: number) => {
    const [x,y] = mercator(lon,lat);
    const tile = {z,x:Math.floor(x),y:Math.floor(y)};
    return result.value.evaluateWithoutErrorHandling({ zoom:18.5 }, {
      type:1, properties:{v}, geometry:[[{x:Math.round((x-tile.x)*extent),y:Math.round((y-tile.y)*extent)}]],
    }, {}, tile);
  };
  const plots = JSON.parse(readFileSync('apps/web/public/data/houses.geojson','utf8')).features;
  let checked = 0;
  for (const {geometry,properties} of plots) {
    const [lon,lat] = geometry.coordinates;
    if (properties.v < 9 || !cars.some(([x,y]) => Math.abs(lon-x)*90700 < 10 &&
      (lat-y)*110540 > -16 && (lat-y)*110540 < 5)) continue;
    checked++;
    expect(visible(lon,lat,properties.v), String(geometry.coordinates)).toBe(false);
  }
  expect(checked).toBeGreaterThanOrEqual(5);
  for (const [x,y] of cars) {
    expect(visible(x,y,9)).toBe(false);
    expect(visible(x,y-13/110540,14)).toBe(false);
  }
  const [x,y] = cars[7];
  expect(visible(x+13/90700,y,9)).toBe(true);
  expect(visible(x,y+8/110540,9)).toBe(true);
});
