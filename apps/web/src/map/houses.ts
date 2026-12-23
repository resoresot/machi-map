import type { ExpressionSpecification, FilterSpecification, Map } from 'maplibre-gl';
import type { SeasonMode } from '../lib/season';
import { geographicIconSize, groundMetresToPixels } from './geographic-size';
import { METRES_PER_LAT, METRES_PER_LON } from './station-buildings';
import type { Position } from './terrain';
import { CAR_ASSET_IDS, EXTRA_MANSION_ASSET_IDS, SHOGAKUKAN_ASSET_ID } from './parking-cars';

const IMAGE_WIDTH = 64;
const assetPair = (name: string, version: number) => [`${name}.v${version}`, `${name}.v${version}.christmas`] as const;
const basics = ['a', 'b', 'c'].map((p) => assetPair(`deco.house.${p}`, 2));
const housePairs = [
  ...Array.from({ length: 12 }, (_, i) => assetPair(`deco.house.p${String(i + 1).padStart(2, '0')}`, 1)), ...basics,
];
const otherPairs = [assetPair('deco.mansion', 2), assetPair('deco.house.redtile', 1), assetPair('deco.house.brick', 1)] as const;
export const HOUSE_ASSET_IDS = [...housePairs, ...otherPairs].flat();

const mansions = [otherPairs[0][0], ...EXTRA_MANSION_ASSET_IDS];
export const PAINTED_BUILDINGS = [...basics.map(pair => pair[0]), ...mansions,
  'building.gardens-court-ryokuentoshi.v1', 'building.bonheur-ryokuen.v1',
  ...housePairs.slice(0, 12).map(pair => pair[0])];

export const ROADSIDE_BUILDINGS = otherPairs.slice(1).map(pair => pair[0]);
const paintedBuildings = new Set([...PAINTED_BUILDINGS, ...ROADSIDE_BUILDINGS]);

export function seasonalBuildingId(id: string, season: SeasonMode): string {
  return season === 'christmas' && paintedBuildings.has(id) ? id + '.christmas' : id;
}

const ROADSIDE_ROOFS: ExpressionSpecification = ['in', ['get', 'v'], ['literal', [6, 7]]];

function withinRadii(anchors: readonly Position[], metres: number): ExpressionSpecification {
  const sides = 12;
  const radius = metres / Math.cos(Math.PI / sides);
  const coordinates = anchors.map(([lon, lat]) => {
    const ring = Array.from({ length: sides }, (_, i) => {
      const angle = 2 * Math.PI * i / sides;
      return [lon + Math.cos(angle) * radius / METRES_PER_LON, lat + Math.sin(angle) * radius / METRES_PER_LAT];
    });
    return [[...ring, ring[0]]];
  });
  return ['within', { type: 'MultiPolygon', coordinates }];
}

function withinMansionClearance(anchors: readonly Position[]): ExpressionSpecification {
  if (anchors.length <= 8) return withinRadii(anchors, 12);
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const [lon, lat] of anchors) {
    west = Math.min(west, lon); east = Math.max(east, lon);
    south = Math.min(south, lat); north = Math.max(north, lat);
  }
  // within reprojects each tested ring per feature. Short-circuit with small
  // bounding rectangles, leaving only nearby 12 m rings for the worker.
  const dx = 13 / METRES_PER_LON, dy = 13 / METRES_PER_LAT;
  const bounds: ExpressionSpecification = ['within', {
    type: 'Polygon',
    coordinates: [[[west - dx, south - dy], [east + dx, south - dy], [east + dx, north + dy],
      [west - dx, north + dy], [west - dx, south - dy]]],
  }];
  const axis = (east - west) * METRES_PER_LON >= (north - south) * METRES_PER_LAT ? 0 : 1;
  const sorted = [...anchors].sort((a, b) => a[axis] - b[axis]);
  const middle = Math.floor(sorted.length / 2);
  return ['all', bounds, ['any', withinMansionClearance(sorted.slice(0, middle)),
    withinMansionClearance(sorted.slice(middle))]];
}

// Both sprites grow upward from their bottom anchor. A roof can cover a car
// from farther south than north. Keep the clearance local to each vehicle.
function overlapsParking(cars: readonly Position[]): ExpressionSpecification {
  const dx = 10.5 / METRES_PER_LON;
  const coordinates = cars.map(([x, y]) => {
    const south = y - 17 / METRES_PER_LAT, north = y + 5.5 / METRES_PER_LAT;
    return [[[x-dx,south], [x+dx,south], [x+dx,north], [x-dx,north], [x-dx,south]]];
  });
  return ['within', { type: 'MultiPolygon', coordinates }];
}

/** Keep shop clearances and reserve a little space for separately drawn mansions. */
export function detachedHouseFilter(anchors: readonly Position[], mansions: readonly Position[] = [], cars: readonly Position[] = []): FilterSpecification {
  const conditions: ExpressionSpecification[] = [['!=', ['get', 'v'], 5]];
  if (cars.length) conditions.push(['!', overlapsParking(cars)]);
  if (anchors.length) conditions.push(['!', withinRadii(anchors, 14)]);
  if (mansions.length) conditions.push(['any', ROADSIDE_ROOFS, ['!', withinMansionClearance(mansions)]]);
  return conditions.length === 1 ? conditions[0] : ['all', ...conditions];
}

export const houseSpritePx = groundMetresToPixels;

// Square root of painted area / trimmed width, calibrated on the original pair
// for watercolors 10–21 and 01–03. Partially compensate open, low silhouettes.
const coverage = [.84, .855, .91, .825, .745, .955, .865, .805, .855, .83, .745, .85, .865, .72, .875];
const widthForCoverage = (ratio: number) => 13.36 * (.3 + .7 * .82 / ratio);
const targetWidth: ExpressionSpecification = ['match', ['get', 'v'],
  9, widthForCoverage(coverage[0]),
  ...coverage.slice(1).flatMap((ratio, i) => [10 + i, widthForCoverage(ratio)]), 13.36];
const originalWidth: ExpressionSpecification = ['*',
  ['min', ['case', ['==', ['get', 'v'], 14], 15.95, 18.15],
    ['max', 10, ['min', ['*', 1.12, ['get', 'w']], ['+', 10, ['*', 2.32, ['-', ['get', 'w'], 10]]]]]],
  ['case', ROADSIDE_ROOFS, 1, ['==', ['get', 'v'], 14], 0.85 * 0.86, 0.85]];

// Preserve the narrowest lots and roadside roofs. Blend gradually from 11 to 12 m.
export const HOUSE_ICON_SIZE = geographicIconSize(['*',
  ['case', ['==', ['get', 'v'], 5], ['*', .85, ['min', 16.5, ['max', 10, ['get', 'w']]]],
    ROADSIDE_ROOFS, originalWidth,
    ['interpolate', ['linear'], ['number', ['get', 'w']], 11, originalWidth,
      12, ['+', ['*', .18, originalWidth], ['*', .82, targetWidth]]]],
  groundMetresToPixels(1) / IMAGE_WIDTH]);

export const HOUSE_ICON_OPACITY: ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  14.5, ['case', ROADSIDE_ROOFS, 0.84, 0.68],
  17, 0.84, 20, 0.9,
];

export function houseIcon(map: Map, season: SeasonMode): ExpressionSpecification {
  const basic = basics.map(([id]) => seasonalBuildingId(id, season));
  const matches = housePairs.flatMap(([id], i) => [i + 9, seasonalBuildingId(id, season)]);
  const variants = mansions.map(id => seasonalBuildingId(id, season));
  const mansion: ExpressionSpecification = ['match', ['coalesce', ['get', 'variant'], 0],
    1, variants[1], 2, variants[2], 3, variants[3], variants[0]];
  const other = otherPairs.slice(1).flatMap(([normal, winter], i) => {
    return [i + 6, season === 'christmas' ? winter : map.hasImage(normal) ? normal : basic[i + 1]];
  });
  const image: ExpressionSpecification = ['match', ['get', 'v'], 0, basic[0],
    ...matches, 5, mansion, ...other, basic[0]];
  const small: ExpressionSpecification = ['concat', image, ':small'];
  const overview: ExpressionSpecification = ['case', ROADSIDE_ROOFS, small, ['concat', image, ':overview']];
  return ['step', ['zoom'], overview, 15.5, small, 17.5, ['concat', image, ':medium'], 19, image];
}

function trimBuildingImage(id: string, img: HTMLImageElement | ImageBitmap, facade?: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('House sprite canvas is unavailable');
  ctx.drawImage(img, 0, 0);
  if (facade) {
    // Preserve the original sprite alpha when repainting its facade.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(facade, 0, 0, img.width, img.height);
  }
  const rgba = ctx.getImageData(0, 0, img.width, img.height);
  let left = img.width, right = 0, top = img.height, bottom = 0;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (rgba.data[(y * img.width + x) * 4 + 3] <= 24) continue;
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left || bottom <= top) throw new Error(`Empty building sprite: ${id}`);
  const w = right - left, h = bottom - top;
  if (CAR_ASSET_IDS.some(car => car === id)) {
    // Behind the tires, inside the existing crop so the anchor and scale stay fixed.
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.translate(left + w * .5, bottom - h * .105);
    ctx.scale(w * .48, h * .105);
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, 'rgba(70,53,39,.27)');
    shade.addColorStop(1, 'rgba(70,53,39,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  const pixels = ctx.getImageData(left, top, w, h);
  canvas.width = w;
  canvas.height = h;
  ctx.putImageData(pixels, 0, 0);
  return { canvas, pixels };
}

function addDownsampledImage(map: Map, id: string, canvas: HTMLCanvasElement, maxWidth: number) {
  if (map.hasImage(id)) return;
  const cut = document.createElement('canvas');
  cut.width = Math.min(canvas.width, maxWidth);
  cut.height = Math.max(1, Math.round(canvas.height * cut.width / canvas.width));
  const context = cut.getContext('2d');
  if (!context) throw new Error('House downsample canvas is unavailable');
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, 0, 0, cut.width, cut.height);
  map.addImage(id, context.getImageData(0, 0, cut.width, cut.height), { pixelRatio: cut.width / IMAGE_WIDTH });
}

/** Smaller cuts keep roof colors from aliasing when the same houses are drawn a few pixels wide. */
export function addHouseImage(map: Map, id: string, img: HTMLImageElement | ImageBitmap, facade?: HTMLImageElement) {
  const { canvas, pixels } = trimBuildingImage(id, img, facade);
  if (id === SHOGAKUKAN_ASSET_ID) addDownsampledImage(map, id + ':128', canvas, 128);
  if (/^(building\.|deco\.(nursery|school|mansion|house|playground)\.)/.test(id)) {
    addDownsampledImage(map, `${id}:medium`, canvas, 160);
  }
  addDownsampledImage(map, `${id}:overview`, canvas, 16);
  addDownsampledImage(map, `${id}:small`, canvas, IMAGE_WIDTH);
  map.addImage(id, pixels, { pixelRatio: canvas.width / IMAGE_WIDTH });
}
