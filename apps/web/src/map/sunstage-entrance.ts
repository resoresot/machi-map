import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon, Position } from 'geojson';
import { MercatorCoordinate, type ExpressionSpecification, type Map as MapLibreMap } from 'maplibre-gl';
import grounds from '../../../../packages/map-style/sunstage-grounds.json';

type WaterArt = 'fountain' | 'west-waterfall' | 'east-waterfall';
type PlantArt = 'flowers' | 'border-flowers' | 'hedge';
type Art = WaterArt | PlantArt;
type Scenery = Feature<Point, { art: PlantArt; scale: number }>;
type WaterScenery = Feature<Point, { art: WaterArt; spanM: number; sizeAtZoom16: number }>;

// Width of the feature at ground level in the 96-pixel drawings.
const ART_GROUND_WIDTH: Record<WaterArt, number> = { fountain: 38, 'west-waterfall': 84, 'east-waterfall': 80 };
const FOUNTAIN_BOWL_RATIO = 0.42;
const WATER_MIN_ZOOM = 16;
const WATER_MAX_ZOOM = 22;
const WORLD_PIXELS_AT_MIN_ZOOM = 512 * 2 ** WATER_MIN_ZOOM;

export const WATER_ART_SIZE: ExpressionSpecification = ['interpolate', ['exponential', 2], ['zoom'],
  WATER_MIN_ZOOM, ['*', ['get', 'sizeAtZoom16'], 1],
  WATER_MAX_ZOOM, ['*', ['get', 'sizeAtZoom16'], 2 ** (WATER_MAX_ZOOM - WATER_MIN_ZOOM)]];

function midpoint([ax, ay]: Position, [bx, by]: Position): Position {
  return [(ax + bx) / 2, (ay + by) / 2];
}

function boundsCenter(ring: Position[]): Position {
  const longitude = ring.map(([x]) => x);
  const latitude = ring.map(([, y]) => y);
  return midpoint([Math.min(...longitude), Math.min(...latitude)], [Math.max(...longitude), Math.max(...latitude)]);
}

function waterScenery(): WaterScenery[] {
  return grounds.features.flatMap(({ id, properties, geometry }) => {
    const place = (art: WaterArt, coordinates: Position, widthM: number): WaterScenery => {
      const [lon, lat] = coordinates;
      const unitsPerMetre = MercatorCoordinate.fromLngLat([lon, lat]).meterInMercatorCoordinateUnits();
      const widthRatio = art === 'fountain' ? FOUNTAIN_BOWL_RATIO : 1;
      const sizeAtZoom16 = widthM * unitsPerMetre * WORLD_PIXELS_AT_MIN_ZOOM * widthRatio / ART_GROUND_WIDTH[art];
      return { type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { art, spanM: widthM, sizeAtZoom16 } };
    };
    if (properties.kind === 'waterfall' && geometry.type === 'Point' && typeof properties.spanM === 'number') {
      return [place(id === 'sunstage-west-waterfall' ? 'west-waterfall' : 'east-waterfall', (geometry as Point).coordinates, properties.spanM)];
    }
    if (properties.kind !== 'fountain' || geometry.type !== 'Polygon') return [];
    const [ring] = (geometry as Polygon).coordinates;
    const [lon, lat] = boundsCenter(ring);
    const longitudes = ring.map(([x]) => x);
    const span = (Math.max(...longitudes) - Math.min(...longitudes)) / 360;
    const metres = span / MercatorCoordinate.fromLngLat([lon, lat]).meterInMercatorCoordinateUnits();
    return [place('fountain', [lon, lat], metres)];
  });
}

function entranceScenery(): Scenery[] {
  return grounds.features.flatMap(({ id, properties, geometry }) => {
    const place = (art: PlantArt, scale: number, coordinates: Position): Scenery => ({
      type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { art, scale },
    });
    if (properties.kind !== 'entrance-planting') return [];
    if (geometry.type === 'MultiPolygon') {
      return (geometry as MultiPolygon).coordinates.map(([ring]) => place('hedge', 0.60, boundsCenter(ring)));
    }
    if (geometry.type !== 'Polygon') return [];
    const [ring] = (geometry as Polygon).coordinates;
    if (id === 'sunstage-east-north-flowerbed') return [place('flowers', 0.70, boundsCenter(ring))];
    if (id === 'sunstage-west-waterfall-flowerbed') return [place('flowers', 0.50, boundsCenter(ring))];
    // The two long beds have four pairs of vertices on either side of their mapped planting strip.
    const rim = ring.slice(0, -1);
    const centerline = rim.slice(0, rim.length / 2).map((coordinate, index) =>
      midpoint(coordinate, rim[rim.length - 1 - index]));
    return centerline.flatMap((position, index) => {
      const patch = place('border-flowers', 0.39, position);
      const ahead = centerline[index + 1];
      return ahead ? [patch, place('border-flowers', 0.32, midpoint(position, ahead))] : [patch];
    });
  });
}

export const SUNSTAGE_WATER_SCENERY: FeatureCollection<Point, WaterScenery['properties']> = {
  type: 'FeatureCollection', features: waterScenery(),
};

const FOUNTAIN_BASINS: FeatureCollection<Polygon> = {
  type: 'FeatureCollection',
  features: grounds.features.flatMap(({ properties, geometry }) => {
    if (properties.kind !== 'fountain' || geometry.type !== 'Polygon') return [];
    const [outer] = (geometry as Polygon).coordinates;
    const [lon, lat] = boundsCenter(outer);
    // The outer stone rim belongs to the mapped polygon. Inset the water from that physical rim.
    const inset = outer.map(([x, y]) => [lon + (x - lon) * 0.85, lat + (y - lat) * 0.85]);
    return [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [inset] }, properties: {} }];
  }),
};

export const SUNSTAGE_ENTRANCE_SCENERY: FeatureCollection<Point, Scenery['properties']> = {
  type: 'FeatureCollection', features: entranceScenery(),
};

const INK = '#272923';
const STONE = '#f3e6c7';
const STONE_SHADE = '#b8a484';
const FOAM = '#d9f6f6';
const STONE_GREY = '#a5a5a0';
const DARK_BOWL = '#444c47';
const LEAF = '#68a555';
const LEAF_LIGHT = '#96c56a';

function illustration(art: Art): ImageData | undefined {
  const canvas = document.createElement('canvas');
  const pixelRatio = 2;
  const size = 96;
  canvas.width = canvas.height = size * pixelRatio;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(pixelRatio, pixelRatio);
  context.lineCap = context.lineJoin = 'round';

  const shape = (path: string, fill?: string, stroke = INK, width = 3) => {
    const outline = new Path2D(path);
    if (fill) {
      context.fillStyle = fill;
      context.fill(outline);
    }
    context.strokeStyle = stroke;
    context.lineWidth = width;
    context.stroke(outline);
  };
  const oval = (x: number, y: number, rx: number, ry: number, fill: string, outlined = true) => {
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fillStyle = fill;
    context.fill();
    if (outlined) {
      context.lineWidth = 3;
      context.strokeStyle = INK;
      context.stroke();
    }
  };
  const flowers = (edged: boolean) => {
    if (edged) {
      oval(48, 67, 42, 13, STONE_SHADE);
      oval(48, 62, 42, 12, STONE);
    }
    shape('M 14 60 Q 15 54 23 55 Q 24 47 35 50 Q 42 44 49 50 Q 60 44 67 51 Q 77 48 81 57 Q 88 62 79 67 Q 66 73 47 71 Q 24 73 14 64 Z',
      LEAF, edged ? INK : '#476d3c', edged ? 3 : 2);
    for (const [x, y, petal] of [[28, 57, '#f5b37e'], [38, 64, '#f2a3af'], [46, 53, '#f6d38b'], [58, 60, '#efa2b3'], [69, 55, '#f6d38b'], [75, 64, '#f3afbb']] as const) {
      shape(`M ${x - 4} ${y} q -2 -4 2 -5 q 2 -3 4 0 q 5 -1 4 3 q 1 5 -5 5 q -4 1 -5 -3 Z`, petal, INK, 1.2);
      oval(x, y - 1.8, 1.7, 1.7, '#f9e8ad', false);
    }
  };

  if (art === 'flowers' || art === 'border-flowers') flowers(art === 'flowers');
  if (art === 'hedge') {
    oval(48, 65, 38, 11, '#cdb38d');
    shape('M 12 61 Q 9 54 17 50 Q 17 41 28 43 Q 31 35 41 39 Q 50 34 57 40 Q 67 35 73 44 Q 82 43 85 52 Q 92 59 84 65 Q 62 74 36 70 Q 16 69 12 61 Z', LEAF);
    shape('M 21 53 q 7 -5 13 0 m 6 -7 q 7 -4 12 0 m 5 13 q 7 -5 15 -1', undefined, LEAF_LIGHT, 3.2);
  }
  if (art === 'fountain') {
    oval(48, 47, 16, 3.8, FOAM, false);
    shape('M 44 24 L 52 24 L 53 46 Q 48 49 43 46 Z', DARK_BOWL, INK, 1.4);
    shape('M 29 26 Q 48 33 67 26 Q 63 35 48 36 Q 33 35 29 26 Z', DARK_BOWL, INK, 1.4);
    oval(48, 26, 19, 4.8, DARK_BOWL);
    shape('M 30 27 Q 31 39 33 43 M 35 29 L 36 43 M 40 31 L 40 45 M 56 31 L 56 45 M 61 29 L 60 43 M 66 27 L 64 43', undefined, FOAM, 1.7);
    shape('M 44 13 L 52 13 L 52 27 Q 48 29 44 27 Z', DARK_BOWL, INK, 1.4);
    shape('M 38 13 Q 48 17 58 13 Q 54 19 48 19 Q 42 19 38 13 Z', DARK_BOWL, INK, 1.4);
    oval(48, 13, 10, 3, DARK_BOWL, false);
    shape('M 40 13 L 41 23 M 56 13 L 55 23 M 48 13 Q 46 8 48 5 Q 51 9 50 13', undefined, FOAM, 1.7);
  }
  if (art === 'west-waterfall') {
    shape('M 10 17 L 86 17 L 90 21 L 90 47 L 6 47 L 6 21 Z', STONE_GREY, INK, 2);
    shape('M 14 21 L 82 21 L 82 46 L 14 46 Z', '#4f7c86', INK, 1.2);
    shape('M 17 23 L 17 44 M 22 23 L 21 45 M 28 23 L 28 45 M 35 23 L 34 44 M 42 23 L 42 45 M 49 23 L 48 45 M 55 23 L 56 44 M 62 23 L 61 45 M 68 23 L 68 44 M 75 23 L 76 45 M 15 45 L 81 45', undefined, FOAM, 1.8);
  }
  if (art === 'east-waterfall') {
    shape('M 37 12 L 37 25 L 43 25 L 43 18 Q 43 14 48 14 Q 53 14 53 18 L 53 25 L 59 25 L 59 12 Z', STONE, INK, 1.6);
    shape('M 35 12 Q 35 3 48 2 Q 61 3 61 12 Z', '#5db6c5', INK, 1.6);
    shape('M 42 6 Q 40 8 40 11 M 53 6 Q 56 8 56 11', undefined, FOAM, 1.3);
    shape('M 8 27 Q 48 22 88 27 L 85 44 Q 46 52 8 44 Z', STONE_GREY, INK, 1.7);
    shape('M 8 27 Q 48 22 88 27 Q 48 37 8 27 Z', '#dad7c8', INK, 1.5);
    shape('M 14 29 Q 48 38 82 29 L 81 43 Q 48 51 14 43 Z', '#4f7c86', INK, 1.3);
    shape('M 19 31 L 18 42 M 26 32 L 24 44 M 32 33 L 31 45 M 41 34 L 40 46 M 48 34 L 49 46 M 56 34 L 57 45 M 64 33 L 65 44 M 72 32 L 74 43 M 78 31 L 79 42 M 15 43 Q 48 50 81 43', undefined, FOAM, 1.7);
  }
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

const SCENERY_SOURCE = 'sunstage-entrance-scenery';
const WATER_SCENERY_SOURCE = 'sunstage-water-scenery';

export function addSunStageEntranceStyle(map: MapLibreMap) {
  const artwork = new Set<Art>([
    ...SUNSTAGE_ENTRANCE_SCENERY.features.map(({ properties }) => properties.art),
    ...SUNSTAGE_WATER_SCENERY.features.map(({ properties }) => properties.art),
  ]);
  for (const art of artwork) {
    const image = illustration(art);
    if (image) map.addImage(`sunstage-${art}`, image, { pixelRatio: 2 });
  }

  map.addLayer({ id: 'sunstage-entry-planting', type: 'fill', source: 'sunstage-grounds', minzoom: 15.5,
    filter: ['==', ['get', 'kind'], 'entrance-planting'],
    paint: { 'fill-color': '#a2b978', 'fill-opacity': 0.72, 'fill-outline-color': '#6f8759' } });
  map.addLayer({ id: 'sunstage-fountain-stone', type: 'fill', source: 'sunstage-grounds', minzoom: WATER_MIN_ZOOM,
    filter: ['==', ['get', 'kind'], 'fountain'],
    paint: { 'fill-color': STONE_GREY, 'fill-outline-color': '#666b65' } });
  map.addSource('sunstage-fountain-basin', { type: 'geojson', data: FOUNTAIN_BASINS });
  map.addLayer({ id: 'sunstage-fountain-water', type: 'fill', source: 'sunstage-fountain-basin', minzoom: WATER_MIN_ZOOM,
    paint: { 'fill-color': '#79a7af', 'fill-outline-color': '#606f68' } });
  map.addSource(WATER_SCENERY_SOURCE, { type: 'geojson', data: SUNSTAGE_WATER_SCENERY, maxzoom: 19 });
  map.addLayer({ id: WATER_SCENERY_SOURCE, type: 'symbol', source: WATER_SCENERY_SOURCE, minzoom: WATER_MIN_ZOOM,
    layout: {
      'icon-image': ['concat', 'sunstage-', ['get', 'art']],
      'icon-size': WATER_ART_SIZE,
      'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'symbol-z-order': 'viewport-y',
    } });
  map.addSource(SCENERY_SOURCE, { type: 'geojson', data: SUNSTAGE_ENTRANCE_SCENERY, maxzoom: 19 });
  map.addLayer({ id: SCENERY_SOURCE, type: 'symbol', source: SCENERY_SOURCE, minzoom: 16,
    layout: {
      'icon-image': ['concat', 'sunstage-', ['get', 'art']],
      'icon-size': ['interpolate', ['exponential', 1.4], ['zoom'],
        16, ['*', 0.16, ['get', 'scale']], 17.5, ['*', 0.24, ['get', 'scale']], 19, ['*', 0.48, ['get', 'scale']]],
      'icon-offset': [0, -14],
      'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'symbol-z-order': 'viewport-y',
    } });
}
