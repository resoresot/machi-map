import type { FeatureCollection, Point, Polygon } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import nurseryYards from '../../../../packages/map-style/nursery-yards.json';
import { withBase } from '../lib/base';
import { geographicIconSize, groundMetresToPixels } from './geographic-size';

const YARD_LAYER = 'nursery-yards';
export const NURSERY_PLAYGROUND_LAYER = 'nursery-playgrounds';
const PLAYGROUND_MIN_ZOOM = 15.8;
const PLAYGROUND_ARTWORK_WIDTH = 80;

const YARDS: FeatureCollection<Polygon> = {
  type: 'FeatureCollection',
  features: nurseryYards.map(({ id, yard }) => ({
    type: 'Feature', id, geometry: { type: 'Polygon', coordinates: [yard] }, properties: {},
  })),
};

const PLAYGROUNDS: FeatureCollection<Point, { id: string; image: string; widthMetres: number }> = {
  type: 'FeatureCollection',
  features: nurseryYards.flatMap(({ id, artwork }) => artwork ? [{
    type: 'Feature', id, geometry: { type: 'Point', coordinates: artwork.position },
    properties: { id, image: `yard-${id}`, widthMetres: artwork.widthMetres },
  }] : []),
};
export function addNurseryYards(map: MapLibreMap, beforeTrees?: string) {
  map.addSource(YARD_LAYER, { type: 'geojson', data: YARDS });
  map.addLayer({
    id: YARD_LAYER, type: 'fill', source: YARD_LAYER, minzoom: 15.4,
    paint: { 'fill-color': '#DCD0B3', 'fill-opacity': 0.73, 'fill-outline-color': '#CBBE9C' },
  }, beforeTrees);
  const available: typeof PLAYGROUNDS = { type: 'FeatureCollection', features: [] };
  map.addSource(NURSERY_PLAYGROUND_LAYER, { type: 'geojson', data: available, promoteId: 'id' });
  const source = map.getSource<GeoJSONSource>(NURSERY_PLAYGROUND_LAYER)!;
  map.addLayer({
    id: NURSERY_PLAYGROUND_LAYER, type: 'symbol', source: NURSERY_PLAYGROUND_LAYER, minzoom: PLAYGROUND_MIN_ZOOM,
    layout: {
      'icon-image': ['get', 'image'], 'icon-anchor': 'bottom',
      'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport',
      'icon-size': geographicIconSize(['*', ['get', 'widthMetres'], groundMetresToPixels(1) / PLAYGROUND_ARTWORK_WIDTH]),
    },
  });
  const requested = new Set<string>();
  let active = true;
  const loadVisiblePlaygrounds = () => {
    const zoom = map.getZoom();
    if (zoom < PLAYGROUND_MIN_ZOOM) return;
    const { clientWidth, clientHeight } = map.getCanvas();
    for (const feature of PLAYGROUNDS.features) {
      const { image, widthMetres } = feature.properties;
      if (requested.has(image)) continue;
      // At close zoom the illustration can be visible with its ground anchor outside the canvas.
      const margin = Math.max(36, groundMetresToPixels(widthMetres, zoom));
      const [lon, lat] = feature.geometry.coordinates;
      const { x, y } = map.project([lon, lat]);
      if (x < -margin || x > clientWidth + margin || y < -margin || y > clientHeight + margin) continue;
      requested.add(image);
      void map.loadImage(withBase(`/data/nursery/${image}.webp`)).then(({ data }) => {
        if (!active) return;
        map.addImage(image, data, { pixelRatio: data.width / PLAYGROUND_ARTWORK_WIDTH });
        available.features.push(feature);
        source.setData(available);
      }).catch((error: unknown) => console.warn('Unable to load the nursery playground illustration', image, error));
    }
  };
  const dispose = () => {
    active = false;
    map.off('moveend', loadVisiblePlaygrounds);
    map.off('resize', loadVisiblePlaygrounds);
    map.off('style.load', dispose);
    map.off('remove', dispose);
  };
  map.on('moveend', loadVisiblePlaygrounds);
  map.on('resize', loadVisiblePlaygrounds);
  // A listener registered with once() during style.load fires on that same event.
  map.on('style.load', dispose);
  map.on('remove', dispose);
  loadVisiblePlaygrounds();
}
