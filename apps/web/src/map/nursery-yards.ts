import type { FeatureCollection, Polygon } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import nurseryYards from '../../../../packages/map-style/nursery-yards.json';

const YARD_LAYER = 'nursery-yards';

const YARDS: FeatureCollection<Polygon> = {
  type: 'FeatureCollection',
  features: nurseryYards.map(({ id, yard }) => ({
    type: 'Feature', id, geometry: { type: 'Polygon', coordinates: [yard] }, properties: {},
  })),
};

export function addNurseryYards(map: MapLibreMap, beforeTrees?: string) {
  map.addSource(YARD_LAYER, { type: 'geojson', data: YARDS });
  map.addLayer({
    id: YARD_LAYER, type: 'fill', source: YARD_LAYER, minzoom: 15.4,
    paint: { 'fill-color': '#E6D9BE', 'fill-opacity': 0.72, 'fill-outline-color': '#CBBFA2' },
  }, beforeTrees);
}
