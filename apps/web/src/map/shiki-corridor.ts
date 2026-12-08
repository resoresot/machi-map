import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';
import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import data from '../../../../packages/map-style/shiki-corridor.json';
import type { SeasonMode } from '../lib/season';
import { geographicIconSize } from './geographic-size';
import { METRES_PER_LAT, METRES_PER_LON } from './station-buildings';
import type { Position } from './terrain';

const radians = (degrees: number) => degrees * Math.PI / 180;
export const SHIKI_BRICK_BRIDGE = { ...data.brickBridge, coordinate: data.brickBridge.coordinate as Position };
export const SHIKI_RAIL_PORTAL = { ...data.railPortal, coordinate: data.railPortal.coordinate as Position };
export const SHIKI_RAIL_LOOKOUT = data.railLookout;
export const SHIKI_RAIL_ANGLE = radians(SHIKI_RAIL_PORTAL.centrelineAngle - 90);

export function lookoutPosition([across, along]: number[]): Position {
  const [lon, lat] = SHIKI_RAIL_PORTAL.coordinate;
  const c = Math.cos(SHIKI_RAIL_ANGLE), s = Math.sin(SHIKI_RAIL_ANGLE);
  return [lon + (across * c - along * s) / METRES_PER_LON, lat + (across * s + along * c) / METRES_PER_LAT];
}

const CANOPIES = {
  yamamomo: { dark: '#27583E', light: '#588859', width: 20, height: 27 },
  ginkgo: { dark: '#9A642B', light: '#F6D26C' },
  zelkova: { dark: '#365A35', light: '#96AE62', width: 61, height: 45 },
  maple: { dark: '#8E4037', light: '#CF7260', width: 20, height: 23 },
  metasequoia: { dark: '#574B30', light: '#BF7C48', width: 34, height: 63 },
  sakura: { dark: '#A46172', light: '#FFE7EC', width: 58, height: 38 },
  yaezakura: { dark: '#9A455E', light: '#F6ADC0', width: 61, height: 41 },
};
type Species = keyof typeof CANOPIES;
type TreeProperties = { species: Species; group: string; placement: 'approximate' };
export const SHIKI_TREES = data.trees as FeatureCollection<Point, TreeProperties>;

export function shikiTreeClearance(position: number[], margin: number) {
  const [lon, lat] = position;
  const [portalLon, portalLat] = SHIKI_RAIL_PORTAL.coordinate;
  const east = (lon - portalLon) * METRES_PER_LON, north = (lat - portalLat) * METRES_PER_LAT;
  const c = Math.cos(SHIKI_RAIL_ANGLE), s = Math.sin(SHIKI_RAIL_ANGLE);
  const along = north * c - east * s, across = east * c + north * s;
  // The plaza has its own planter, and the paved entry should remain visible.
  if (along >= 0 && along <= 26 && Math.abs(across) < 8) return false;
  return !SHIKI_TREES.features.some(({ geometry: { coordinates: [x, y] } }) =>
    Math.hypot((x - lon) * METRES_PER_LON, (y - lat) * METRES_PER_LAT) < margin);
}

function across(position: Position, orientation: number, distance: number): Position {
  const angle = radians(orientation);
  return [position[0] + Math.cos(angle) * distance / METRES_PER_LON,
    position[1] + Math.sin(angle) * distance / METRES_PER_LAT];
}

function mapLine(kind: string, coordinates: number[][]): Feature<LineString> {
  return { type: 'Feature', properties: { kind }, geometry: { type: 'LineString', coordinates } };
}

const deck = SHIKI_BRICK_BRIDGE;
const portal = SHIKI_RAIL_PORTAL;
export const SHIKI_CROSSING_LINES: FeatureCollection<LineString> = {
  type: 'FeatureCollection',
  features: [
    mapLine('underpass', deck.walkway),
    mapLine('overpass', [-1, 1].map((side) => across(deck.coordinate, deck.deckAngle, side * deck.span / 2))),
    mapLine('portal', [-1, 1].map((side) => across(portal.coordinate, portal.centrelineAngle - 90, side * 6.4))),
  ],
};

function lookoutArea(kind: string, vertices: number[][]): Feature<Polygon, { kind: string }> {
  return {
    type: 'Feature', properties: { kind },
    geometry: { type: 'Polygon', coordinates: [[...vertices, vertices[0]].map(lookoutPosition)] },
  };
}

export function lookoutCircle([x, y]: number[], radius: number): [number, number][] {
  return Array.from({ length: 20 }, (_, i) => {
    const angle = i * 2 * Math.PI / 20;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });
}

const lookout = SHIKI_RAIL_LOOKOUT;
export const SHIKI_LOOKOUT_FOOTPRINT = {
  type: 'FeatureCollection',
  features: [
    lookoutArea('paving', lookout.outline),
    lookoutArea('apron', lookout.apron),
    lookoutArea('steps', [[-4, 16.5], [4, 16.5], [3.5, 19], [-3.5, 19]]),
    lookoutArea('entrance', [[-3.5, 19], [3.5, 19], [3.2, 26], [-3.6, 26]]),
    lookoutArea('medallion', lookoutCircle(lookout.entranceMedallion, lookout.entranceMedallionRadius)),
    lookoutArea('planter', lookoutCircle(lookout.planter, lookout.planterRadius)),
    {
      type: 'Feature', properties: { kind: 'fence' },
      geometry: { type: 'LineString', coordinates: lookout.fence.map(lookoutPosition) },
    },
  ],
} satisfies FeatureCollection<LineString | Polygon, { kind: string }>;

export const SHIKI_LOOKOUT_FLAT_LAYERS = ['shiki-rail-portal', 'shiki-lookout-surface', 'shiki-lookout-fence'];

// Paths use a shared 80 px frame. Distinct branching angles and crown shapes
// keep the landmarks identifiable even when details are too small to resolve.
// A street ginkgo has a clear upright leader and steep, tapering sprays.
const GINKGO_CROWN = 'M39 4 Q43 1 45 7 L44 11 Q48 9 50 15 L48 21 Q53 19 55 25 L53 31 Q57 29 58 36 L55 42 Q60 41 60 48 Q60 53 55 54 Q58 58 52 61 Q48 65 44 61 Q41 67 35 63 Q29 66 27 60 Q21 63 20 57 Q17 55 20 50 L23 46 Q18 44 22 38 L26 33 Q22 31 26 26 L31 21 Q29 18 33 14 L36 11 Q35 7 39 4 Z';
const ZELKOVA_CROWN = 'M35 11 Q41 4 48 10 Q58 7 61 15 Q72 15 71 24 Q80 29 72 39 Q67 44 59 38 Q59 49 48 43 Q39 51 34 43 Q23 47 22 39 Q11 43 8 34 Q2 28 10 21 Q10 12 21 15 Q24 7 35 11 Z';
const METASEQUOIA_CROWN = 'M40 4 L44 13 43 17 48 23 46 25 50 31 47 32 53 40 49 40 55 49 51 48 58 57 54 56 59 63 48 61 41 67 35 62 21 64 25 58 23 57 29 49 26 50 32 41 28 42 34 33 31 33 36 25 34 26 39 16 36 19 Z';
const CHERRY_CROWN = 'M33 17 Q36 10 44 15 Q52 10 57 17 Q66 14 69 23 Q78 23 76 32 Q79 43 66 44 Q63 50 54 46 Q46 53 38 48 Q28 53 23 45 Q12 48 9 40 Q2 38 7 31 Q3 23 13 21 Q15 15 24 17 Q27 12 33 17 Z';
const DISTINCT_CROWNS: Partial<Record<Species, { crown: string; branches: string; texture: string; accent: string }>> = {
  zelkova: { crown: ZELKOVA_CROWN, branches: 'M40 76 Q43 57 34 46 Q28 36 15 24 M41 65 Q47 50 58 39 L69 27 M39 58 Q35 43 41 29 M36 50 Q26 47 17 39',
    texture: 'M14 22 Q21 18 28 22 M31 17 Q40 13 48 17 M54 18 Q63 15 68 23 M10 32 Q16 29 23 32 M27 32 Q37 26 45 31 M49 33 Q56 27 64 31',
    accent: '#B9CC7B' },
  metasequoia: { crown: METASEQUOIA_CROWN, branches: 'M40 76 L40 22 M40 60 L29 52 M40 61 L53 51 M40 45 L33 38 M40 45 L50 36',
    texture: 'M39 16 L43 21 M35 28 L40 25 46 30 M32 37 L40 32 48 39 M30 45 L40 40 51 47 M28 54 L40 49 53 56 M26 61 L40 56 55 62',
    accent: '#D89B61' },
  sakura: { crown: CHERRY_CROWN, branches: 'M40 76 Q39 60 29 52 L17 35 M39 66 Q45 54 57 48 L69 36 M35 60 Q36 52 40 39 M48 55 L60 55',
    texture: '', accent: '#FFF7F6' },
  yaezakura: { crown: CHERRY_CROWN, branches: 'M40 76 Q39 58 31 53 L15 33 M40 64 Q50 55 56 45 L71 35 M36 59 L41 39 M52 52 L64 49',
    texture: '', accent: '#FFE2E8' },
};

function drawGinkgo(context: CanvasRenderingContext2D) {
  const { dark, light } = CANOPIES.ginkgo;
  const crown = new Path2D(GINKGO_CROWN);
  const trunk = new Path2D('M34 78 Q37 73 37 64 L39 34 L41 16 L42 11 L42 35 L41 62 Q41 73 46 78 Q39 80 34 78 Z');
  const branches = new Path2D('M39 65 Q40 47 41 32 L42 12 M40 61 Q28 51 25 40 L24 37 M35 52 Q30 42 32 30 L34 23 M41 60 Q50 51 54 41 L55 34 M43 50 Q48 41 47 33 L47 25 M40 42 Q36 35 37 24 L38 15 M42 35 Q46 27 46 19');
  context.fillStyle = '#715445';
  context.fill(trunk);
  context.lineCap = 'round';
  context.strokeStyle = '#AD8B64';
  context.lineWidth = 1;
  context.stroke(new Path2D('M40 77 Q41 72 40 67'));

  const wash = context.createLinearGradient(26, 8, 58, 67);
  wash.addColorStop(0, light);
  wash.addColorStop(0.55, '#DFAB46');
  wash.addColorStop(1, '#AD7132');
  context.fillStyle = wash;
  context.fill(crown);
  context.strokeStyle = dark;
  context.lineWidth = 1.3;
  context.stroke(crown);

  context.save();
  context.clip(crown);
  context.strokeStyle = '#84603E';
  context.lineWidth = 1.65;
  context.stroke(branches);

  // Build patches of autumn foliage with small fan-shaped leaves. The soft
  // wash shows through the gaps and keeps the tree legible at overview zoom.
  const tufts = [
    [41, 11, 5, 9], [45, 23, 6, 10], [34, 24, 6, 8], [50, 34, 7, 10],
    [29, 37, 7, 11], [24, 50, 6, 8], [33, 49, 8, 12], [53, 49, 7, 11],
    [43, 57, 9, 7],
  ];
  const leaf = new Path2D('M0 0 Q-1.5 -0.9 -2.1 -2.5 Q-1.4 -4 -0.3 -3.6 L0 -3.2 0.3 -3.6 Q1.4 -4 2.1 -2.5 Q1.5 -0.9 0 0 Z');
  const colors = ['#F4C45C', '#FFE089', '#DEAC48', '#CF9339', '#FFDA74'];
  let seed = 239;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (const [x, y, width, height] of tufts) {
    for (let i = 0; i < 37; i++) {
      const angle = next() * 2 * Math.PI;
      const distance = Math.sqrt(next());
      const leafScale = 0.48 + next() * 0.58;
      context.save();
      context.translate(x + Math.cos(angle) * distance * width, y + Math.sin(angle) * distance * height);
      context.rotate(Math.sin(angle) * 1.35);
      context.scale(leafScale, leafScale);
      context.fillStyle = colors[Math.floor(next() * colors.length)];
      context.fill(leaf);
      context.restore();
    }
  }
  context.restore();
}

function drawDistinctCrown(context: CanvasRenderingContext2D, species: Species, design: NonNullable<typeof DISTINCT_CROWNS[Species]>) {
  const { dark, light } = CANOPIES[species];
  const crown = new Path2D(design.crown);
  const branches = new Path2D(design.branches);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = species === 'metasequoia' ? 3.2 : 4;
  context.strokeStyle = '#62493B';
  context.stroke(branches);
  const fill = context.createLinearGradient(23, 11, 53, 60);
  fill.addColorStop(0, light);
  fill.addColorStop(1, dark);
  context.fillStyle = fill;
  context.fill(crown);
  context.lineWidth = 1.65;
  context.strokeStyle = dark;
  context.stroke(crown);
  context.save();
  context.clip(crown);
  context.lineWidth = 1.55;
  context.strokeStyle = '#64474477';
  context.stroke(branches);
  if (design.texture) {
    context.lineWidth = 2.25;
    context.strokeStyle = design.accent;
    context.stroke(new Path2D(design.texture));
  } else {
    // Keep the small clusters in the crown, with layered flowers for the double cherry.
    const double = species === 'yaezakura';
    let seed = 143;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 71; i++) {
      const x = 7 + next() * 70, y = 13 + next() * 39;
      const radius = (double ? 1.8 : 1.25) + (i % 4) * 0.36;
      context.fillStyle = i % 3 === 0 ? light : design.accent;
      context.beginPath();
      for (let petal = 0; petal < 5; petal++) {
        const angle = petal * 2 * Math.PI / 5;
        const px = x + Math.cos(angle) * radius * 0.62, py = y + Math.sin(angle) * radius * 0.62;
        context.moveTo(px + radius * 0.68, py);
        context.arc(px, py, radius * 0.68, 0, 2 * Math.PI);
      }
      context.fill();
      context.fillStyle = double ? '#BE5C81' : '#DB919D';
      context.beginPath();
      context.arc(x, y, radius * 0.31, 0, 2 * Math.PI);
      context.fill();
    }
  }
  context.restore();
}

function canopyImage(species: Species) {
  const design = DISTINCT_CROWNS[species];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = design || species === 'ginkgo' ? 80 : 56;
  const context = canvas.getContext('2d');
  if (!context) return;
  if (species === 'ginkgo') {
    drawGinkgo(context);
  } else if (design) {
    drawDistinctCrown(context, species, design);
  } else {
    const { dark, light, width, height } = CANOPIES[species];
    const base = 52;
    const centre = 28;
    const top = base - height - 8;
    context.lineCap = 'round';
    context.strokeStyle = '#715748';
    context.lineWidth = 2.7;
    context.beginPath();
    context.moveTo(centre, base);
    context.lineTo(centre, top + height * 0.45);
    context.stroke();

    const clusters = [[0, 0.35, 0.65], [-0.46, 0.52, 0.66], [0.46, 0.48, 0.64], [0, 0.68, 0.85]];
    const fill = context.createLinearGradient(12, top, 36, top + height);
    fill.addColorStop(0, light);
    fill.addColorStop(1, dark);
    context.fillStyle = fill;
    context.strokeStyle = dark;
    context.lineWidth = 1.15;
    for (const [x, y, size] of clusters) {
      context.beginPath();
      context.ellipse(centre + x * width, top + y * height, width * size * 0.7, height * size * 0.4, 0, 0, 2 * Math.PI);
      context.fill();
      context.stroke();
    }
  }
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

const SHIKI_TREE_LAYER = 'shiki-corridor-trees';
const SHIKI_TREE_SIZE = geographicIconSize(0.59, 16.2);
const speciesList = Object.keys(CANOPIES) as Species[];
export const WINTER_SHIKI_IDS = speciesList.map((species) => `shiki-tree-${species}.christmas`);

function treeImage(map: MapLibreMap, mode: SeasonMode): ExpressionSpecification {
  const species: ExpressionSpecification = ['get', 'species'];
  const normal: ExpressionSpecification = ['concat', 'shiki-tree-', species];
  const [first, ...winter] = mode === 'christmas'
    ? speciesList.filter((_, index) => map.hasImage(WINTER_SHIKI_IDS[index]))
      .map((name) => [name, `shiki-tree-${name}.christmas`] as const)
    : [];
  return first ? ['match', species, first[0], first[1], ...winter.flat(), normal] : normal;
}

export function setShikiTreeSeason(map: MapLibreMap, mode: SeasonMode) {
  if (map.getLayer(SHIKI_TREE_LAYER)) map.setLayoutProperty(SHIKI_TREE_LAYER, 'icon-image', treeImage(map, mode));
}

export function addShikiWinterImage(map: MapLibreMap, id: string, source: HTMLImageElement | ImageBitmap) {
  const normal = map.getImage(id.replace(/\.christmas$/, ''));
  if (!normal) throw new Error(`Normal-season tree not registered: ${id}`);
  const canvas = document.createElement('canvas');
  canvas.width = normal.data.width;
  canvas.height = normal.data.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Tree image context is unavailable');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  map.addImage(id, ctx.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: normal.pixelRatio });
}

/** Decorations are style-local. Call after the main promenade line and before point symbols. */
export function addShikiCorridorStyle(map: MapLibreMap, beforeId?: string, mode: SeasonMode = 'normal') {
  map.addSource('shiki-crossings', { type: 'geojson', data: SHIKI_CROSSING_LINES });
  map.addLayer({
    id: 'shiki-underpass-casing', type: 'line', source: 'shiki', minzoom: 13,
    filter: ['==', ['get', 'underpass'], true],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#FFFDF9', 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 6, 16, 11, 18, 20],
      'line-opacity': 0.9 },
  }, beforeId);
  map.addLayer({
    id: 'shiki-underpass', type: 'line', source: 'shiki', minzoom: 13,
    filter: ['==', ['get', 'underpass'], true],
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': '#BA6C7E', 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 3.5, 16, 6.5, 18, 12],
      'line-opacity': 0.85, 'line-dasharray': [1.15, 1] },
  }, beforeId);
  map.addLayer({
    id: 'shiki-overpass', type: 'line', source: 'shiki-crossings', minzoom: 15,
    filter: ['==', ['get', 'kind'], 'overpass'],
    layout: { 'line-cap': 'butt' },
    paint: { 'line-color': '#936759', 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 2, 19, 6] },
  }, beforeId);
  map.addLayer({
    id: 'shiki-rail-portal', type: 'line', source: 'shiki-crossings', minzoom: 15.5,
    filter: ['==', ['get', 'kind'], 'portal'],
    paint: { 'line-color': '#6C6C63', 'line-width': ['interpolate', ['linear'], ['zoom'], 16, 2, 19, 5] },
  }, beforeId);
  map.addSource('shiki-rail-lookout', { type: 'geojson', data: SHIKI_LOOKOUT_FOOTPRINT });
  map.addLayer({
    id: 'shiki-lookout-surface', type: 'fill', source: 'shiki-rail-lookout', minzoom: 15.5,
    filter: ['==', ['geometry-type'], 'Polygon'],
    paint: {
      'fill-color': ['match', ['get', 'kind'], 'apron', '#A7AD82', 'steps', '#B9AD9E', 'planter', '#667651',
        'medallion', '#C49386', '#E2DCD1'],
      'fill-outline-color': '#877B6D',
    },
  }, beforeId);
  map.addLayer({
    id: 'shiki-lookout-fence', type: 'line', source: 'shiki-rail-lookout', minzoom: 15.5,
    filter: ['==', ['get', 'kind'], 'fence'],
    paint: { 'line-color': '#6C7878', 'line-width': ['interpolate', ['linear'], ['zoom'], 16, 1.5, 19, 3] },
  }, beforeId);

  for (const species of speciesList) {
    const normal = canopyImage(species);
    if (normal) map.addImage(`shiki-tree-${species}`, normal, { pixelRatio: 2 });
  }
  map.addSource('shiki-trees', { type: 'geojson', data: SHIKI_TREES });
  map.addLayer({
    id: SHIKI_TREE_LAYER, type: 'symbol', source: 'shiki-trees',
    layout: {
      visibility: 'none',
      'icon-image': treeImage(map, mode),
      'icon-size': SHIKI_TREE_SIZE,
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-padding': 0,
      'icon-pitch-alignment': 'viewport',
    },
  }, beforeId);
}
