import { MercatorCoordinate, type Map } from 'maplibre-gl';
import { withBase } from '../lib/base';

export type Position = [number, number];
export type GroundHeight = (position: Position) => number;
export const TERRAIN_EXAGGERATION = 2.2;
export const TERRAIN_SOURCE = 'gsi-dem';
export const SHADE_LAYER = 'gsi-shade';
export const SHADE_SOURCE = 'gsi-shade-tiles';

type GridMeta = {
  zoom: number; x: number; y: number; width: number; height: number; step: number;
  bounds: [number, number, number, number];
};

export function sampleHeightGrid(meta: GridMeta, bytes: ArrayBuffer): GroundHeight {
  const { zoom, x, y, width, height, step } = meta;
  if (![zoom, x, y, width, height, step].every(Number.isInteger) || step <= 0 || width < 2 || height < 2 || bytes.byteLength !== width * height * 2) {
    throw new Error('Invalid terrain height grid');
  }
  const scale = (2 ** zoom * 256) / step;
  const data = new DataView(bytes);
  const value = (col: number, row: number) => data.getInt16(2 * (row * width + col), true) / 10;
  return (position) => {
    const m = MercatorCoordinate.fromLngLat(position);
    const col = m.x * scale - x * 256 / step;
    const row = m.y * scale - y * 256 / step;
    if (row < 0 || col < 0 || row >= height - 1 || col >= width - 1) return 0;
    const i = Math.floor(col), j = Math.floor(row);
    const u = col - i, v = row - j;
    return (1 - v) * ((1 - u) * value(i, j) + u * value(i + 1, j))
      + v * ((1 - u) * value(i, j + 1) + u * value(i + 1, j + 1));
  };
}

export async function loadHeightGrid(signal: AbortSignal) {
  const [metaResponse, gridResponse] = await Promise.all([
    fetch(withBase('/dem/grid.json'), { signal }),
    fetch(withBase('/dem/grid.bin'), { signal }),
  ]);
  if (!metaResponse.ok || !gridResponse.ok) throw new Error('GSI terrain files are unavailable');
  const [meta, grid]: [GridMeta, ArrayBuffer] = await Promise.all([metaResponse.json(), gridResponse.arrayBuffer()]);
  const heightAt = sampleHeightGrid(meta, grid);
  const [x0, y0, x1, y1] = meta.bounds;
  const n = 2 ** meta.zoom;
  // Move the bounds a tiny fraction inward to avoid floating-point rounding
  // requesting an adjacent tile. The outer elevations are already tapered to zero.
  const inset = 1e-5;
  const sw = new MercatorCoordinate((x0 + inset) / n, (y1 - inset) / n).toLngLat();
  const ne = new MercatorCoordinate((x1 - inset) / n, (y0 + inset) / n).toLngLat();
  const bounds: [number, number, number, number] = [sw.lng, sw.lat, ne.lng, ne.lat];
  return { bounds, heightAt };
}

export function addTerrainStyle(map: Map, bounds: [number, number, number, number]) {
  const common = { tileSize: 256, minzoom: 12, maxzoom: 15, bounds };
  map.addSource(TERRAIN_SOURCE, { ...common, type: 'raster-dem', encoding: 'terrarium',
    tiles: [withBase('/dem/{z}/{x}/{y}.png')] });
  map.addSource(SHADE_SOURCE, { ...common, type: 'raster', tiles: [withBase('/dem/shade/{z}/{x}/{y}.png')] });
  map.addLayer({ id: SHADE_LAYER, type: 'raster', source: SHADE_SOURCE, minzoom: 13,
    layout: { visibility: 'none' }, paint: {
      'raster-fade-duration': 0, 'raster-resampling': 'nearest', 'raster-contrast': 0.24,
    } }, 'water');
}
