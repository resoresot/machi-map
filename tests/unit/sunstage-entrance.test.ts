import { describe, expect, it } from 'vitest';
import { SUNSTAGE_ENTRANCE_SCENERY, SUNSTAGE_WATER_SCENERY, WATER_ART_SIZE } from '../../apps/web/src/map/sunstage-entrance';

describe('Sun Stage entrance scenery', () => {
  it('places the round fountain above its surveyed basin', () => {
    const fountain = SUNSTAGE_WATER_SCENERY.features.find((feature) => feature.properties.art === 'fountain');
    expect(fountain).toBeDefined();
    expect(fountain?.geometry.coordinates[0]).toBeCloseTo(139.524475, 5);
    expect(fountain?.geometry.coordinates[1]).toBeCloseTo(35.439758, 5);
    expect(fountain?.properties.spanM).toBeCloseTo(7, 0);
  });

  it('distinguishes the curved east wall and straight west wall at their respective plazas', () => {
    const waterfalls = SUNSTAGE_WATER_SCENERY.features
      .filter((feature) => feature.properties.art.endsWith('waterfall'))
      .map(({ properties, geometry }) => [properties.art, geometry.coordinates, properties.spanM]);
    expect(waterfalls).toEqual([
      ['west-waterfall', [139.523165, 35.440691], 9],
      ['east-waterfall', [139.525169, 35.440495], 8],
    ]);
  });

  it('doubles the displayed water scenery width for every map zoom level', () => {
    const [interpolation, curve, input, minZoom, minSize, maxZoom, maxSize] = WATER_ART_SIZE;
    expect([interpolation, curve, input, minZoom, maxZoom]).toEqual([
      'interpolate', ['exponential', 2], ['zoom'], 16, 22,
    ]);
    expect(minSize).toEqual(['*', ['get', 'sizeAtZoom16'], 1]);
    expect(maxSize).toEqual(['*', ['get', 'sizeAtZoom16'], 2 ** 6]);
    expect(SUNSTAGE_WATER_SCENERY.features.every(({ properties }) => properties.sizeAtZoom16 > 0)).toBe(true);
  });

  it('follows both entrance planting curves and keeps the north entrance walkway open', () => {
    const border = SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) => properties.art === 'border-flowers');
    const west = border.filter(({ geometry }) => geometry.coordinates[0] < 139.52447);
    const east = border.filter(({ geometry }) => geometry.coordinates[0] > 139.52447 && geometry.coordinates[1] < 35.44);
    expect(west).toHaveLength(7);
    expect(east).toHaveLength(7);
    const flowerbeds = SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) => properties.art === 'flowers');
    expect(flowerbeds.map(({ geometry }) => geometry.coordinates[1] > 35.443)).toEqual([false, true]);
    const hedgeLongitudes = SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) => properties.art === 'hedge')
      .map(({ geometry }) => geometry.coordinates[0]);
    expect(hedgeLongitudes).toHaveLength(2);
    expect(hedgeLongitudes[0]).toBeLessThan(139.5252);
    expect(hedgeLongitudes[1]).toBeGreaterThan(139.52524);
  });
});
