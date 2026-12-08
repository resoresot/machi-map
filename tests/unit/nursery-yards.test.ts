import { describe, expect, it, vi } from 'vitest';
import { createPropertyExpression, latest } from '@maplibre/maplibre-gl-style-spec';
import type { Map as MapLibreMap, SymbolLayerSpecification } from 'maplibre-gl';
import { addNurseryYards, NURSERY_PLAYGROUND_LAYER } from '../../apps/web/src/map/nursery-yards';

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

  it('renders the Naeba equipment at the same ground width from the overview to maximum zoom', async () => {
    const addLayer = vi.fn<(layer: SymbolLayerSpecification) => void>();
    const setData = vi.fn();
    const map = {
      addSource: vi.fn(), addLayer, addImage: vi.fn(), on: vi.fn(), getSource: () => ({ setData }),
      loadImage: vi.fn().mockResolvedValue({ data: sprite }),
      getZoom: () => 18, getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
      project: ([, lat]: [number, number]) => ({ x: lat > 35.44 && lat < 35.441 ? 195 : -300, y: 422 }),
    } as unknown as MapLibreMap;
    addNurseryYards(map);
    await Promise.resolve();
    const layer = addLayer.mock.calls.find(([layer]) => layer.id === NURSERY_PLAYGROUND_LAYER)?.[0];
    const size = createPropertyExpression(layer?.layout?.['icon-size'], 'icon-size', latest.layout_symbol['icon-size']);
    if (size.result !== 'success') throw new Error(JSON.stringify(size.value));
    const [feature] = setData.mock.lastCall![0].features;
    expect(feature.id).toBe('ryokuen-naeba-nursery');
    const widthAt = (zoom: number) => 80 * size.value.evaluate({ zoom }, { type: 1, properties: feature.properties });
    expect(widthAt(16)).toBeCloseTo(8.23, 1);
    expect(widthAt(17.5) / widthAt(16.5)).toBeCloseTo(2);
    expect(widthAt(20) / widthAt(19)).toBeCloseTo(2);
  });

  it('loads each visible illustration once, and ignores loads from a superseded style', async () => {
    const addSource = vi.fn();
    const addLayer = vi.fn();
    const addImage = vi.fn();
    const off = vi.fn();
    const on = vi.fn<(_event: string, _listener: () => void) => void>();
    const loadImage = vi.fn().mockResolvedValue({ data: sprite });
    const setData = vi.fn();
    let visible = false;
    const map = {
      addSource, addLayer, addImage, loadImage, on, off, getSource: () => ({ setData }),
      getZoom: () => 18, getCanvas: () => ({ clientWidth: 390, clientHeight: 844 }),
      project: ([lon]: [number, number]) => ({ x: visible && lon < 139.52 ? 30 : -300, y: 50 }),
    } as unknown as MapLibreMap;
    const listener = (event: string) => on.mock.calls.findLast(([name]) => name === event)![1];

    addNurseryYards(map);
    const playgroundLayer = addLayer.mock.calls.find(([layer]) => layer.id === NURSERY_PLAYGROUND_LAYER)?.[0];
    expect(playgroundLayer).toMatchObject({
      type: 'symbol', source: 'nursery-playgrounds', minzoom: 15.8,
      layout: { 'icon-anchor': 'bottom', 'icon-ignore-placement': true, 'icon-image': ['get', 'image'] },
    });
    expect(loadImage).not.toHaveBeenCalled();

    const move = listener('moveend');
    visible = true;
    move();
    move();
    expect(loadImage).toHaveBeenCalledTimes(1);
    expect(loadImage).toHaveBeenCalledWith(expect.stringMatching(/\/data\/nursery\/yard-yokohama-rumbiny-nursery\.webp$/));
    listener('style.load')();
    await Promise.resolve();
    expect(off).toHaveBeenCalledWith('moveend', move);
    expect(addImage).not.toHaveBeenCalled();

    addNurseryYards(map);
    await Promise.resolve();
    expect(addImage).toHaveBeenCalledExactlyOnceWith('yard-yokohama-rumbiny-nursery', sprite, { pixelRatio: 2 });
    expect(setData).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      features: [expect.objectContaining({ id: 'yokohama-rumbiny-nursery' })],
    }));
  });
});
