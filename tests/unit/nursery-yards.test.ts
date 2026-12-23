import { watercolorUrl } from '../../apps/web/src/map/watercolor';
import { NURSERY_SCHOOL_ASSET_IDS, NURSERY_SCHOOL_FEATURES, NURSERY_SCHOOL_SIZE, nurseryDisplayIcon } from '../../apps/web/src/map/parking-cars';
import yards from '../../packages/map-style/nursery-yards.json';
import { describe, expect, it, vi } from 'vitest';
import { createExpression, createPropertyExpression, latest } from '@maplibre/maplibre-gl-style-spec';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { addNurseryYards } from '../../apps/web/src/map/nursery-yards';

const sprite = { width: 160, height: 86 };

describe('nursery yards', () => {
  it('keeps the Kashiwa yard without loading an equipment illustration', async () => {
    const addSource = vi.fn();
    const loadImage = vi.fn().mockResolvedValue({ data: sprite });
    const map = {
      addSource, addLayer: vi.fn(), addImage: vi.fn(), on: vi.fn(), loadImage,
      getSource: () => ({ setData: vi.fn() }),
      getZoom: () => 19, getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
      project: ([, lat]: [number, number]) => ({ x: lat > 35.449 ? 195 : -300, y: 422 }),
    } as unknown as MapLibreMap;
    addNurseryYards(map);
    await Promise.resolve();
    expect(addSource).toHaveBeenCalledWith('nursery-yards', expect.objectContaining({
      data: expect.objectContaining({
        features: expect.arrayContaining([expect.objectContaining({ id: 'kashiwa-nursery' })]),
      }),
    }));
    expect(loadImage).not.toHaveBeenCalled();
  });

  it('keeps the integrated Naeba illustration at its surveyed 32 m width through maximum zoom', () => {
    const size = createPropertyExpression(NURSERY_SCHOOL_SIZE, 'icon-size', latest.layout_symbol['icon-size']);
    if (size.result !== 'success') throw new Error(JSON.stringify(size.value));
    const feature = NURSERY_SCHOOL_FEATURES.features.find(f => f.properties.id === 'deco.nursery.naeba.v1')!;
    expect(feature.geometry.coordinates).toEqual([139.526669, 35.440145]);
    const widthAt = (zoom: number) => 64 * size.value.evaluate({ zoom }, { type: 1, properties: feature.properties });
    expect(widthAt(16)).toBeCloseTo(32.92, 1);
    expect(widthAt(17.5) / widthAt(16.5)).toBeCloseTo(2);
    expect(widthAt(20) / widthAt(19)).toBeCloseTo(2);
  });

  it('preserves all three yard polygons below trees, with one integrated image per nursery and no stale style listeners', () => {
    for (const loaded of [false, true]) {
      const map = { addSource: vi.fn(), addLayer: vi.fn(), on: vi.fn(), loadImage: vi.fn(), hasImage: () => loaded };
      addNurseryYards(map as unknown as MapLibreMap, 'landmark-trees');
      expect(yards).toHaveLength(3);
      expect(map.addSource).toHaveBeenCalledExactlyOnceWith('nursery-yards', {
        type: 'geojson', data: { type: 'FeatureCollection', features: yards.map(({ id, yard }) => ({
          id, type: 'Feature', geometry: { type: 'Polygon', coordinates: [yard] }, properties: {},
        })) },
      });
      expect(map.addLayer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        id: 'nursery-yards', source: 'nursery-yards', type: 'fill', minzoom: 15.4,
      }), 'landmark-trees');
      expect(map.on).not.toHaveBeenCalled();
      expect(map.loadImage).not.toHaveBeenCalled();
      const icon = createExpression(nurseryDisplayIcon(map as unknown as MapLibreMap), 'test');
      if (icon.result === 'error') throw Error(JSON.stringify(icon.value));
      for (const name of ['kashiwa', 'naeba', 'rumbiny']) {
        const id = 'deco.nursery.' + name + '.v1';
        expect(NURSERY_SCHOOL_FEATURES.features.filter(f => f.properties.id === id)).toHaveLength(1);
        expect(icon.value.evaluate({ zoom: 20 }, { type: 1, properties: { id } })).toBe(id);
      }
    }
  });
});

it('renders just one Naeba bridge at the mapped yard position and width', () => {
  const bridge = NURSERY_SCHOOL_FEATURES.features.filter(f => f.properties.id === 'deco.playground.naeba-bridge.v1');
  expect(bridge).toHaveLength(1);
  expect(bridge[0].geometry.coordinates).toEqual([139.526780, 35.440027]);
  expect(bridge[0].properties.w).toBe(8);
  expect(NURSERY_SCHOOL_ASSET_IDS).toContain(bridge[0].properties.id);
  expect(watercolorUrl(bridge[0].properties.id)).toContain('naeba-bridge.svg');
});
