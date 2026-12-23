import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon, Position } from 'geojson';
import { MercatorCoordinate, type ExpressionSpecification, type Map as MapLibreMap } from 'maplibre-gl';
import grounds from '../../../../packages/map-style/sunstage-grounds.json';

type WaterArt = 'fountain' | 'west-waterfall' | 'east-waterfall';
type PlantArt = 'flowers' | 'west-flowers' | 'border-flowers' | 'hedge';
type Art = WaterArt | PlantArt;
type FlowerSide = 'west' | 'east';
type Scenery = Feature<Point, { art: PlantArt; scale: number; side?: FlowerSide; between?: boolean }>;
type WaterScenery = Feature<Point, { art: WaterArt; spanM: number; paintedWidth: number; sizeAtZoom16: number }>;

// Painted width, including the outer rim or wall, in the 96 CSS-pixel images.
const PAINTED_WIDTH: Record<WaterArt, number> = { fountain: 84, 'west-waterfall': 86, 'east-waterfall': 82 };
const WATER_MIN_ZOOM = 16;
const WATER_MAX_ZOOM = 20;
const MIN_FOUNTAIN_WIDTH = 44;
const MIN_WATERFALL_WIDTH = 38;
const WORLD_PIXELS_AT_MIN_ZOOM = 512 * 2 ** WATER_MIN_ZOOM;

const FLOWERBED_PAINTED_WIDTH = 86;
const BORDER_PAINTED_WIDTH = 50;
const planting = (flowerbedWidth: number, borderScale: number, hedgeScale: number): ExpressionSpecification =>
  ['case', ['in', ['get', 'art'], ['literal', ['flowers', 'west-flowers']]],
    ['/', ['+', flowerbedWidth, ['*', 20, ['-', ['get', 'scale'], 0.5]]], FLOWERBED_PAINTED_WIDTH],
    ['*', ['get', 'scale'], ['case', ['==', ['get', 'art'], 'border-flowers'], borderScale, hedgeScale]]];
export const PLANT_SIZE: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'],
  16, planting(38, 0.8, 0.42), 17.5, planting(40, 0.88, 0.42), 19, planting(45, 1.05, 0.48),
  20, planting(73, 1.18, 0.65)];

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
      const paintedWidth = PAINTED_WIDTH[art];
      const sizeAtZoom16 = widthM * unitsPerMetre * WORLD_PIXELS_AT_MIN_ZOOM / paintedWidth;
      return { type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { art, spanM: widthM, paintedWidth, sizeAtZoom16 } };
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
    if (id === 'sunstage-west-waterfall-flowerbed') return [place('west-flowers', 0.50, boundsCenter(ring))];
    // The two long beds have four pairs of vertices on either side of their mapped planting strip.
    const rim = ring.slice(0, -1);
    const centerline = rim.slice(0, rim.length / 2).map((coordinate, index) =>
      midpoint(coordinate, rim[rim.length - 1 - index]));
    return centerline.flatMap((position, index) => {
      const side: FlowerSide = id === 'sunstage-east-south-flowers-west' ? 'west' : 'east';
      const patch = (point: Position, between: boolean): Scenery => {
        const flower = place('border-flowers', between ? 0.32 : 0.39, point);
        return { ...flower, properties: { ...flower.properties, side, between } };
      };
      const ahead = centerline[index + 1];
      return ahead ? [patch(position, false), patch(midpoint(position, ahead), true)] : [patch(position, false)];
    });
  });
}

export const SUNSTAGE_WATER_SCENERY: FeatureCollection<Point, WaterScenery['properties']> = {
  type: 'FeatureCollection', features: waterScenery(),
};

function waterArtSize(): ExpressionSpecification {
  const stops = new Set([WATER_MIN_ZOOM, WATER_MAX_ZOOM]);
  for (const { properties } of SUNSTAGE_WATER_SCENERY.features) {
    const minimum = properties.art === 'fountain' ? MIN_FOUNTAIN_WIDTH : MIN_WATERFALL_WIDTH;
    const widthAt16 = properties.sizeAtZoom16 * properties.paintedWidth;
    const crossover = WATER_MIN_ZOOM + Math.log2(minimum / widthAt16);
    if (crossover > WATER_MIN_ZOOM && crossover < WATER_MAX_ZOOM) stops.add(crossover);
  }

  // Include each crossover so interpolation exactly follows the floor and then the measured width.
  const expression: ExpressionSpecification = ['interpolate', ['exponential', 2], ['zoom']];
  const minimum: ExpressionSpecification = ['case', ['==', ['get', 'art'], 'fountain'], MIN_FOUNTAIN_WIDTH, MIN_WATERFALL_WIDTH];
  for (const zoom of [...stops].sort((a, b) => a - b)) {
    expression.push(zoom, ['max', ['/', minimum, ['get', 'paintedWidth']],
      ['*', ['get', 'sizeAtZoom16'], 2 ** (zoom - WATER_MIN_ZOOM)]]);
  }
  return expression;
}

export const WATER_ART_SIZE = waterArtSize();

export const SUNSTAGE_ENTRANCE_SCENERY: FeatureCollection<Point, Scenery['properties']> = {
  type: 'FeatureCollection', features: entranceScenery(),
};

// Move each curve as one piece, using the nearest surveyed point to budget the gap.
function borderTranslation(side: FlowerSide): ExpressionSpecification {
  const sign = side === 'west' ? -1 : 1;
  const fountain = SUNSTAGE_WATER_SCENERY.features.find(({ properties }) => properties.art === 'fountain')!;
  const nearest = Math.min(...SUNSTAGE_ENTRANCE_SCENERY.features
    .filter(({ properties }) => properties.side === side)
    .map(({ geometry }) => sign * (geometry.coordinates[0] - fountain.geometry.coordinates[0])));
  const stops: ExpressionSpecification = ['interpolate', ['linear'], ['zoom']];
  for (const zoom of [16, 16.32, 17, 18, 19, 20]) {
    const factor = 2 ** (zoom - WATER_MIN_ZOOM);
    const distance = nearest / 360 * WORLD_PIXELS_AT_MIN_ZOOM * factor;
    const basinWidth = Math.max(MIN_FOUNTAIN_WIDTH, fountain.properties.sizeAtZoom16 * fountain.properties.paintedWidth * factor);
    const patchScale = zoom < 17.5 ? 0.88 : zoom < 20 ? 1.05 : 1.18;
    const clearance = basinWidth / 2 + BORDER_PAINTED_WIDTH * 0.39 * patchScale / 2 + 2;
    const shift = Math.max(0, Math.ceil(clearance - distance));
    stops.push(zoom, ['literal', [sign * shift || 0, 0]]);
  }
  return stops;
}

const INK = '#272923';
const STONE = '#f3e6c7';
const STONE_SHADE = '#b8a484';
const FOAM = '#f2faf6';
const WATER = '#80b8b3';
const WET_STONE_LINE = '#727b72';
const DARK_BOWL = '#566663';
const BOWL_LINE = '#475955';
const BOWL_WATER = '#689e99';
const FLOWER_LINE = '#657e54';
const LEAF = '#68a555';
const LEAF_LIGHT = '#96c56a';

function illustration(art: Art): ImageData | undefined {
  const canvas = document.createElement('canvas');
  const pixelRatio = 2;
  const size = 96;
  // Equal padding above and below preserves the east wall's scale and centre.
  const padding = art === 'east-waterfall' ? 28 : 0;
  canvas.width = size * pixelRatio;
  canvas.height = (size + 2 * padding) * pixelRatio;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(pixelRatio, pixelRatio);
  if (padding) context.translate(0, padding);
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
  const oval = (x: number, y: number, rx: number, ry: number, fill: string, outline: string | false = INK, width = 3) => {
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fillStyle = fill;
    context.fill();
    if (outline) {
      context.lineWidth = width;
      context.strokeStyle = outline;
      context.stroke();
    }
  };
  const bloom = (x: number, y: number, r: number, color: string) => {
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 0.4;
      oval(x + Math.sin(angle) * r * 0.56, y - Math.cos(angle) * r * 0.46, r * 0.48, r * 0.42, color, false);
    }
    oval(x, y, r * 0.34, r * 0.3, '#fff3a1', false);
  };
  const flowers = (edged: boolean) => {
    if (!edged) {
      oval(48, 66, 24, 9, STONE, FLOWER_LINE, 1.6);
      oval(48, 61, 24, 10, '#60934b', FLOWER_LINE, 1.2);
      shape('M27 60q-3 -13 9 -6q2 -13 9 -3q9 -13 12 2q14 -8 11 7', LEAF_LIGHT, FLOWER_LINE, 1.4);
      for (const [x, y, color] of [[34, 61, '#ed6350'], [48, 55, '#ffbd31'], [61, 62, '#ec5684']] as const) {
        oval(x, y, 8, 6, color, false);
        bloom(x, y - 1, 7.8, color);
      }
      return;
    }
    oval(48, 66, 42, 17, STONE_SHADE, WET_STONE_LINE, 2);
    oval(48, 61, 42, 17, STONE, WET_STONE_LINE, 1.6);
    oval(48, 59, 38, 15, '#528649', FLOWER_LINE, 1.6);
    shape('M14 59Q9 45 23 48Q21 34 36 42Q47 27 55 40Q73 34 72 46Q86 43 82 60Q48 50 14 59Z',
      LEAF_LIGHT, FLOWER_LINE, 2);
    shape('M22 61l6 -6m12 -5l-4 -8m24 10l6 -7m8 16l6 -7', undefined, '#e3ef83', 4);
    for (const [x, y, petal] of [[21, 54, '#ff8474'], [33, 46, '#ffca39'], [48, 42, '#ea5074'],
      [63, 46, '#fff8db'], [76, 54, '#ff9837'], [31, 62, '#ef4772'], [48, 59, '#ffb520'],
      [64, 62, '#ff6560']] as const) bloom(x, y, 8.6, petal);
  };

  if (art === 'flowers' || art === 'border-flowers') flowers(art === 'flowers');
  if (art === 'west-flowers') {
    oval(48, 63, 42, 17, '#477c43', '#415f36', 2);
    oval(48, 60, 40, 15, '#79ab53', false);
    oval(48, 59, 30, 10, '#b8467c', false);
    for (let i = 0; i < 18; i++) {
      const angle = i * Math.PI / 9;
      oval(48 + 35 * Math.cos(angle), 61 + 13 * Math.sin(angle), 4, 2.6, i % 2 ? '#98c863' : '#62934a', false);
    }
    for (const [x, y, r] of [[31, 54, 4], [40, 52, 5], [49, 54, 6], [58, 51, 4], [65, 54, 5],
      [23, 59, 4], [33, 60, 6], [43, 59, 4], [53, 60, 5], [62, 58, 4], [72, 60, 5],
      [30, 64, 4], [39, 66, 5], [48, 64, 6], [57, 66, 4], [66, 64, 5]]) {
      bloom(x, y, r, r === 4 ? '#ffc0db' : '#ec579c');
    }
  }
  if (art === 'hedge') {
    oval(48, 65, 38, 11, '#cdb38d');
    shape('M 12 61 Q 9 54 17 50 Q 17 41 28 43 Q 31 35 41 39 Q 50 34 57 40 Q 67 35 73 44 Q 82 43 85 52 Q 92 59 84 65 Q 62 74 36 70 Q 16 69 12 61 Z', LEAF);
    shape('M 21 53 q 7 -5 13 0 m 6 -7 q 7 -4 12 0 m 5 13 q 7 -5 15 -1', undefined, LEAF_LIGHT, 3.2);
  }
  if (art === 'fountain') {
    // Paint the rim, water and the two metal tiers together at every zoom.
    shape('M 7 60 Q 48 47 89 60 L 87 66 Q 48 88 9 66 Z', '#b7b4a6', WET_STONE_LINE, 1.6);
    oval(48, 60, 41, 14, '#ddd8c7', WET_STONE_LINE, 1.5);
    oval(48, 60, 36, 10, WATER, '#75958e', 1.3);
    shape('M 20 62 Q 30 66 42 66 M 57 64 Q 67 64 76 61', undefined, FOAM, 1.7);
    shape('M 44 27 L 52 27 L 54 60 Q 48 64 42 60 Z', DARK_BOWL, BOWL_LINE, 1.4);
    shape('M 25 34 Q 48 42 71 34 Q 66 45 48 45 Q 30 45 25 34 Z', DARK_BOWL, BOWL_LINE, 1.4);
    oval(48, 34, 23, 5.2, BOWL_WATER, BOWL_LINE, 1.3);
    shape('M 27 35 Q 25 50 19 58 M 33 38 Q 32 49 29 55 M 63 38 Q 64 50 67 55 M 69 35 Q 71 50 77 58', undefined, FOAM, 1.65);
    shape('M 44 15 L 52 15 L 52 34 Q 48 37 44 34 Z', DARK_BOWL, BOWL_LINE, 1.3);
    shape('M 36 17 Q 48 22 60 17 Q 57 25 48 25 Q 39 25 36 17 Z', DARK_BOWL, BOWL_LINE, 1.3);
    oval(48, 17, 12, 3.6, BOWL_WATER, BOWL_LINE, 1.2);
    shape('M 37 18 Q 37 26 33 32 M 59 18 Q 59 26 63 32', undefined, FOAM, 1.55);
    // Broad translucent spills stay visible against pale paving at overview scale.
    const spray = 'M36 33Q33 13 42 17M60 33Q63 13 54 17M43 15Q48 -6 53 15M29 35Q15 32 21 59M67 35Q81 32 75 59';
    shape(spray, undefined, '#46a6bd', 5.8);
    shape(spray, undefined, FOAM, 2.4);
    for (const x of [29, 67]) {
      shape(`M${x - 4} 36q-4 11 -3 24h12q-4 -15 1 -22Z`, '#79dbeddb', '#409bac', 1);
      shape(`M${x} 38q-3 10 0 21`, undefined, FOAM, 2.8);
      oval(x, 60, 9, 2.8, FOAM, false);
      oval(x + 6, 56, 2, 2, FOAM, false);
    }
  }
  if (art === 'west-waterfall' || art === 'east-waterfall') {
    const east = art === 'east-waterfall';
    // Keep the foot at the surveyed point, leaving room for the west flowerbed below.
    if (east) {
      // The white arched pavilion rises behind the curved spillway.
      shape('M26 21V-4H70V21H59V12C59 -2 37 -2 37 12V21Z', '#fffdf1', BOWL_LINE, 2.3);
      shape('M30 3V16M66 3V16', undefined, '#d1d6ce', 3);
      shape('M25 -5C26 -30 70 -30 71 -5Z', '#51b9c3', BOWL_LINE, 2.4);
      shape('M36 -6Q36 -18 48 -23Q60 -18 60 -6M29 -11Q48 -15 67 -11', undefined, '#a7eff1', 1.9);
      shape('M24 -6H72V-1H24Z', '#fffdf1', BOWL_LINE, 1.8);
    }
    for (const x of east ? [20, 76] : [18, 30, 65, 78]) {
      oval(x, east ? 21 : 14, 10, 9, east ? LEAF_LIGHT : LEAF, FLOWER_LINE, 2);
      oval(x - 2, east ? 18 : 10, 5, 3, '#cee67b', false);
    }
    shape(east ? 'M8 21Q48 12 88 21V55Q48 70 8 55Z' : 'M6 16L13 12H83L90 16V56H6Z',
      east ? STONE : '#aab2ac', BOWL_LINE, 2);
    shape(east ? 'M9 22Q48 34 87 22' : 'M8 17H88', undefined, '#fff5d8', 4);
    shape(east ? 'M16 25Q48 34 80 25L83 54Q48 68 13 54Z' : 'M13 19H83L85 54H11Z',
      '#389eb3', BOWL_LINE, 1.6);
    oval(48, 55, 39, 7, '#72d4da', BOWL_LINE, 1.8);
    for (const [x, width] of [[16, 13], [32, 8], [43, 19], [66, 13]]) {
      const y = east ? (x < 30 || x > 60 ? 27 : 30) : 20;
      const h = 54 - y;
      shape(`M${x} ${y}h${width}q-3 11 2 ${h}h-${width + 5}q6 -13 3 -${h}Z`, '#86dfed', '#66cbd8', 1);
      shape(`M${x + 3} ${y}q2 12 -2 ${h - 1}`, undefined, FOAM, 3.4);
    }
    for (let i = 0; i < 9; i++) {
      const x = 16 + 8 * i;
      const y = 52 + (east ? 4 * Math.sin(i * Math.PI / 8) : 0);
      oval(x, y, 6, i % 3 + 3, FOAM, false);
      oval(x + 2, y - 7 - i % 3, 1.7, 1.7, FOAM, false);
    }
    shape('M23 58Q48 63 71 58', undefined, '#dafaff', 2);
    if (east) {
      oval(48, 85, 33, 12, '#589350', FLOWER_LINE, 2);
      oval(48, 82, 29, 10, '#91bd59', false);
      for (const [x, y, color] of [[25, 83, '#9973cf'], [36, 78, '#fffef6'], [48, 75, '#ff80ad'],
        [60, 78, '#fffef6'], [71, 83, '#9973cf'], [37, 86, '#ff80ad'], [48, 85, '#9973cf'],
        [59, 86, '#ff80ad']] as const) bloom(x, y, 6.3, color);
    }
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
  // The sprite already includes its rim and basin. A ground disc protrudes below it when zoomed in.
  map.addSource(WATER_SCENERY_SOURCE, { type: 'geojson', data: SUNSTAGE_WATER_SCENERY, maxzoom: 19 });
  for (const fountain of [false, true]) {
    map.addLayer({ id: fountain ? 'sunstage-fountain-art' : WATER_SCENERY_SOURCE,
      type: 'symbol', source: WATER_SCENERY_SOURCE, minzoom: WATER_MIN_ZOOM,
      filter: [fountain ? '==' : '!=', ['get', 'art'], 'fountain'],
      layout: {
        'icon-image': ['concat', 'sunstage-', ['get', 'art']],
        'icon-size': WATER_ART_SIZE,
        // Centre the painted basin (y=60) over the surveyed point in the 96px image.
        'icon-offset': fountain ? [0, -12] : [
          'interpolate', ['linear'], ['zoom'],
          16, ['case', ['==', ['get', 'art'], 'west-waterfall'], ['literal', [0, -24]], ['literal', [0, 0]]],
          17.5, ['literal', [0, 0]],
        ],
        'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'symbol-z-order': 'viewport-y',
      } });
  }
  map.addSource(SCENERY_SOURCE, { type: 'geojson', data: SUNSTAGE_ENTRANCE_SCENERY, maxzoom: 19 });
  for (const side of [null, 'west', 'east'] as const) {
    map.addLayer({
      id: side ? `sunstage-border-flowers-${side}` : SCENERY_SOURCE,
      type: 'symbol', source: SCENERY_SOURCE, minzoom: 16,
      filter: side ? ['==', ['coalesce', ['get', 'side'], ''], side] : ['!=', ['get', 'art'], 'border-flowers'],
      layout: {
        'icon-image': ['concat', 'sunstage-', ['get', 'art']],
        'icon-size': PLANT_SIZE,
        'icon-offset': ['case', ['==', ['get', 'art'], 'hedge'], ['literal', [0, -35]], ['literal', [0, -14]]],
        'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'symbol-z-order': 'viewport-y',
      },
      paint: side ? {
        'icon-translate': borderTranslation(side),
        'icon-translate-anchor': 'map',
        // At overview zooms the four surveyed midline points already draw a continuous arc.
        'icon-opacity': ['interpolate', ['linear'], ['zoom'], 17, ['case', ['boolean', ['get', 'between'], false], 0, 1], 18, 1],
      } : {},
    });
  }
}
