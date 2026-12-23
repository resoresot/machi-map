import { describe, expect, it, vi } from 'vitest';
import { addSunStageEntranceStyle, SUNSTAGE_ENTRANCE_SCENERY, SUNSTAGE_WATER_SCENERY, PLANT_SIZE, WATER_ART_SIZE } from '../../apps/web/src/map/sunstage-entrance';

import { MercatorCoordinate } from 'maplibre-gl';
import { createPropertyExpression, latest, validateStyleMin, featureFilter } from '@maplibre/maplibre-gl-style-spec';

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

  it('uses the larger of the surveyed width and the readable minimum through zoom 20', () => {
    const parsed = createPropertyExpression(WATER_ART_SIZE, 'layout.icon-size', latest.layout_symbol['icon-size']);
    if (parsed.result === 'error') throw Error(JSON.stringify(parsed.value));
    const paintedWidths = { fountain: 84, 'west-waterfall': 86, 'east-waterfall': 82 };
    for (const { properties, geometry } of SUNSTAGE_WATER_SCENERY.features) {
      const [lon, lat] = geometry.coordinates;
      const metresToWorld = MercatorCoordinate.fromLngLat([lon, lat]).meterInMercatorCoordinateUnits();
      const measured = (zoom: number) => properties.spanM * metresToWorld * 512 * 2 ** zoom;
      const at = (zoom: number) => paintedWidths[properties.art] * parsed.value.evaluate({ zoom }, { type: 1, properties });
      const minimum = properties.art === 'fountain' ? 44 : 38;
      expect(at(16.32), properties.art).toBeCloseTo(minimum, 1);
      for (const zoom of [17.2, 18.5, 19, 19.5, 20]) {
        expect(at(zoom), `${properties.art} at ${zoom}`).toBeCloseTo(Math.max(minimum, measured(zoom)), 5);
      }
      expect(at(20), properties.art).toBeCloseTo(measured(20), 5);
    }
  });

  it('keeps both independent flowerbeds readable and at least four metres wide at maximum zoom', () => {
    const parsed = createPropertyExpression(PLANT_SIZE, 'layout.icon-size', latest.layout_symbol['icon-size']);
    if (parsed.result === 'error') throw Error(JSON.stringify(parsed.value));
    const beds = SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) => ['flowers', 'west-flowers'].includes(properties.art));
    for (const { properties } of beds) {
      const width = (zoom: number) => 86 * parsed.value.evaluate({ zoom }, { type: 1, properties });
      expect(width(16.32)).toBeGreaterThanOrEqual(38);
      expect(width(20)).toBeGreaterThanOrEqual(66);
      expect(width(20)).toBeGreaterThan(width(16.32));
    }
  });

  it('draws a wide blue-green basin and white flowing water inside the fountain image', () => {
    const fills: { color: string; radius: number }[] = [];
    const strokes: string[] = [];
    let radius = 0;
    let basinCentre: [number, number] | undefined;
    const context = {
      fillStyle: '', strokeStyle: '', scale() {}, translate() {}, beginPath() { radius = 0; },
      ellipse(x: number, y: number, rx: number) {
        radius = rx;
        if (rx === 36) basinCentre = [x, y];
      },
      fill(path?: object) { fills.push({ color: this.fillStyle, radius: path ? 0 : radius }); },
      stroke() { strokes.push(this.strokeStyle); },
      getImageData() { return {}; },
    };
    const layers = new Map<string, import('maplibre-gl').SymbolLayerSpecification>();
    const images = new Map<string, { fills: typeof fills; strokes: typeof strokes }>();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    vi.stubGlobal('Path2D', class {});
    try {
      addSunStageEntranceStyle({
        addImage(id: string) { images.set(id, { fills: fills.splice(0), strokes: strokes.splice(0) }); },
        addLayer(layer: import('maplibre-gl').SymbolLayerSpecification) { layers.set(layer.id, layer); }, addSource() {},
      } as never);
    } finally { vi.unstubAllGlobals(); }
    expect.soft(layers.has('sunstage-fountain-stone')).toBe(false);
    expect.soft(layers.has('sunstage-fountain-water')).toBe(false);
    const east = images.get('sunstage-east-waterfall')!;
    expect.soft(east.fills.map(f => f.color)).toEqual(expect.arrayContaining(
      ['#fffdf1', '#51b9c3', '#9973cf', '#ff80ad', '#fffef6']));
    expect.soft(images.get('sunstage-west-flowers')?.fills.map(f => f.color))
      .toEqual(expect.arrayContaining(['#477c43', '#ec579c', '#ffc0db']));
    const plants = layers.get('sunstage-entrance-scenery')!;
    expect(validateStyleMin({ version: 8, sources: {
      'sunstage-entrance-scenery': { type: 'geojson', data: SUNSTAGE_ENTRANCE_SCENERY },
      'sunstage-water-scenery': { type: 'geojson', data: SUNSTAGE_WATER_SCENERY },
    }, layers: [...layers.values()].filter(layer => layer.type === 'symbol') }).map(error => error.message)).toEqual([]);
    const fallsLayer = layers.get('sunstage-water-scenery')!;
    const rawOffset = fallsLayer.layout!['icon-offset']!;
    const offset = createPropertyExpression(Array.isArray(rawOffset) && typeof rawOffset[0] === 'number' ? ['literal', rawOffset] : rawOffset,
      'layout.icon-offset', latest.layout_symbol['icon-offset']);
    if (offset.result === 'error') throw Error(JSON.stringify(offset.value));
    // Foam reaches y=63 on a 96px canvas. Keep it above the west pin at overview.
    expect.soft(offset.value.evaluate({ zoom: 16.32 }, { type: 1, properties: { art: 'west-waterfall' } })[1] + 63 - 48)
      .toBeLessThan(0);
    expect(offset.value.evaluate({ zoom: 20 }, { type: 1, properties: { art: 'west-waterfall' } })).toEqual([0, 0]);
    expect(offset.value.evaluate({ zoom: 16 }, { type: 1, properties: { art: 'east-waterfall' } })).toEqual([0, 0]);
    const filter = featureFilter(plants.filter, 'filter');
    expect(SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) =>
      filter.filter({ zoom: 16 }, { type: 1, properties })).map(f => f.properties.art).sort())
      .toEqual(['flowers', 'hedge', 'hedge', 'west-flowers']);
    for (const side of ['east', 'west']) {
      const border = featureFilter(layers.get('sunstage-border-flowers-' + side)!.filter, 'filter');
      const selected = SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) =>
        border.filter({ zoom: 16 }, { type: 1, properties }));
      expect(selected.map(f => f.properties.side)).toEqual(Array(7).fill(side));
      const falls = images.get('sunstage-' + side + '-waterfall')!;
      expect(falls.fills.filter(f => f.color === '#f2faf6').length).toBeGreaterThanOrEqual(5);
    }
    const fountain = images.get('sunstage-fountain')!;
    expect(fountain.fills).toContainEqual({ color: '#80b8b3', radius: 36 });
    expect(fountain.strokes.filter(color => color === '#f2faf6').length).toBeGreaterThanOrEqual(4);
    expect(fountain.strokes).not.toContain('#272923');
    const blooms = images.get('sunstage-border-flowers')!;
    expect(blooms.fills.filter(({ radius }) => radius === 8)).toHaveLength(3);

    const [x, y] = basinCentre!;
    const [offsetX, offsetY] = layers.get('sunstage-fountain-art')!.layout!['icon-offset'] as [number, number];
    expect([x - 48 + offsetX, y - 48 + offsetY]).toEqual([0, 0]);
    const centre = SUNSTAGE_WATER_SCENERY.features.find(({ properties }) => properties.art === 'fountain')!;
    for (const [side, sign] of [['west', -1], ['east', 1]] as const) {
      const layer = layers.get(`sunstage-border-flowers-${side}`)!;
      const parsed = createPropertyExpression(layer.paint!['icon-translate']!, 'paint.icon-translate', latest.paint_symbol['icon-translate']);
      if (parsed.result === 'error') throw Error(JSON.stringify(parsed.value));
      const nearest = Math.min(...SUNSTAGE_ENTRANCE_SCENERY.features
        .filter(({ geometry, properties }) => properties.art === 'border-flowers' && sign * (geometry.coordinates[0] - centre.geometry.coordinates[0]) > 0)
        .map(({ geometry }) => sign * (geometry.coordinates[0] - centre.geometry.coordinates[0])));
      const xAt = (zoom: number) => nearest * 512 * 2 ** zoom / 360;
      expect(xAt(16.32) + sign * parsed.value.evaluate({ zoom: 16.32 })[0]).toBeGreaterThanOrEqual(29);
      expect(parsed.value.evaluate({ zoom: 20 })).toEqual([0, 0]);
    }

  });

  it('follows both entrance planting curves and keeps the north entrance walkway open', () => {
    const border = SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) => properties.art === 'border-flowers');
    const west = border.filter(({ geometry }) => geometry.coordinates[0] < 139.52447);
    const east = border.filter(({ geometry }) => geometry.coordinates[0] > 139.52447 && geometry.coordinates[1] < 35.44);
    expect(west).toHaveLength(7);
    expect(east).toHaveLength(7);
    const flowerbeds = SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) => ['flowers', 'west-flowers'].includes(properties.art));
    expect(flowerbeds.map(f => f.properties.art)).toEqual(['west-flowers', 'flowers']);
    expect(flowerbeds.map(({ geometry }) => geometry.coordinates[1] > 35.443)).toEqual([false, true]);
    const hedgeLongitudes = SUNSTAGE_ENTRANCE_SCENERY.features.filter(({ properties }) => properties.art === 'hedge')
      .map(({ geometry }) => geometry.coordinates[0]);
    expect(hedgeLongitudes).toHaveLength(2);
    expect(hedgeLongitudes[0]).toBeLessThan(139.5252);
    expect(hedgeLongitudes[1]).toBeGreaterThan(139.52524);
  });
});
