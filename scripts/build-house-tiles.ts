import { mkdirSync, writeFileSync } from 'node:fs';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt, fromVectorTileJs, GeoJSONWrapper } from '@maplibre/vt-pbf';
import type { HousePoints } from '../apps/web/src/map/building-mesh';

const MIN_ZOOM = 13;
const MAX_ZOOM = 17;
const EXTENT = 8192;
const tileX = (lon: number, zoom: number) => Math.floor((lon + 180) / 360 * 2 ** zoom);
const tileY = (lat: number, zoom: number) =>
  Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** zoom);

export function writeHouseTiles(houses: HousePoints, output: URL) {
  const features = houses.features.flatMap(({ geometry, properties }) => {
    const { lod, v, w, osm } = properties;
    if (lod !== 'detail') return [];
    return [{ type: 'Feature' as const, geometry, properties: { v, w, ...((v === 6 || v === 7) && { osm }) } }];
  });
  if (features.length === 0) throw new Error('Missing detailed house points');

  const bounds = features.reduce<[number, number, number, number]>(([west, south, east, north], feature) => {
    const [lon, lat] = feature.geometry.coordinates;
    return [Math.min(west, lon), Math.min(south, lat), Math.max(east, lon), Math.max(north, lat)];
  }, [Infinity, Infinity, -Infinity, -Infinity]);

  const index = new GeoJSONVT({ type: 'FeatureCollection', features }, {
    maxZoom: MAX_ZOOM, extent: EXTENT, buffer: EXTENT / 64, indexMaxZoom: 0, indexMaxPoints: 0,
  });
  const format = { version: 2, extent: EXTENT };
  const emptyLayer = new GeoJSONWrapper([], format);
  emptyLayer.name = 'houses';
  const emptyTile = fromVectorTileJs({ layers: { houses: emptyLayer } });
  for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
    for (let x = tileX(bounds[0], z); x <= tileX(bounds[2], z); x++) {
      const directory = new URL(`${z}/${x}/`, output);
      mkdirSync(directory, { recursive: true });
      for (let y = tileY(bounds[3], z); y <= tileY(bounds[1], z); y++) {
        const tile = index.getTile(z, x, y);
        // Include empty tiles inside the bounds so the static host never returns the application shell.
        const body = tile ? fromGeojsonVt({ houses: tile }, format) : emptyTile;
        writeFileSync(new URL(`${y}.pbf`, directory), body);
      }
    }
  }
  writeFileSync(new URL('tiles.json', output), JSON.stringify({
    tilejson: '3.0.0',
    tiles: ['./{z}/{x}/{y}.pbf'],
    bounds,
    minzoom: MIN_ZOOM,
    maxzoom: MAX_ZOOM,
    vector_layers: [{ id: 'houses', fields: { v: 'Number', w: 'Number', osm: 'Number' } }],
  }) + '\n');
}
