import type { ExpressionSpecification, FilterSpecification, Map } from 'maplibre-gl';
import type { SeasonMode } from '../lib/season';
import { geographicIconSize, groundMetresToPixels } from './geographic-size';
import { METRES_PER_LAT, METRES_PER_LON } from './station-buildings';
import type { Position } from './terrain';

const IMAGE_WIDTH = 64;
const assetPair = (name: string, version: number) => [`${name}.v${version}`, `${name}.v${version}.christmas`] as const;
const basics = ['a', 'b', 'c'].map((p) => assetPair(`deco.house.${p}`, 2));
const housePairs = [
  ...Array.from({ length: 12 }, (_, i) => assetPair(`deco.house.p${String(i + 1).padStart(2, '0')}`, 1)), ...basics,
];
const otherPairs = [assetPair('deco.mansion', 2), assetPair('deco.house.redtile', 1), assetPair('deco.house.brick', 1)] as const;
export const HOUSE_ASSET_IDS = [...housePairs, ...otherPairs].flat();

/** Clear the shop's immediate surroundings before the houses are drawn. */
export function detachedHouseFilter(anchors: readonly Position[]): FilterSpecification {
  const sides = 12;
  const radius = 14 / Math.cos(Math.PI / sides);
  const coordinates = anchors.map(([lon, lat]) => {
    const ring = Array.from({ length: sides }, (_, i) => {
      const angle = 2 * Math.PI * i / sides;
      return [lon + Math.cos(angle) * radius / METRES_PER_LON, lat + Math.sin(angle) * radius / METRES_PER_LAT];
    });
    return [[...ring, ring[0]]];
  });
  return coordinates.length === 0 ? true :
    ['any', ['==', ['get', 'v'], 5], ['!', ['within', { type: 'MultiPolygon', coordinates }]]];
}

export const houseSpritePx = groundMetresToPixels;

export const HOUSE_ICON_SIZE = geographicIconSize(['*', ['get', 'w'], groundMetresToPixels(1) / IMAGE_WIDTH]);

const ROADSIDE_ROOFS: ExpressionSpecification = ['in', ['get', 'v'], ['literal', [6, 7]]];

export const HOUSE_ICON_OPACITY: ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  14.5, ['case', ROADSIDE_ROOFS, 1, 0.72],
  17, 1,
];

export function houseIcon(map: Map, season: SeasonMode): ExpressionSpecification {
  const ids = (pair: readonly [string, string]) => season === 'christmas' ? [pair[1], pair[0]] : [pair[0]];
  const loaded = (pair: readonly [string, string], fallback: readonly [string, string]) =>
    [...ids(pair), ...ids(fallback)].find((id) => map.hasImage(id)) ?? pair[0];
  const matches = housePairs.flatMap((pair, i) => [i + 9, loaded(pair, basics[i % basics.length])]);
  const other = otherPairs.flatMap((pair, i) => [i + 5, loaded(pair, basics[i])]);
  const image: ExpressionSpecification = ['match', ['get', 'v'], 0, loaded(basics[0], basics[0]),
    ...matches, ...other, loaded(basics[0], basics[0])];
  const small: ExpressionSpecification = ['concat', image, ':small'];
  const overview: ExpressionSpecification = ['case', ROADSIDE_ROOFS, small, ['concat', image, ':overview']];
  return ['step', ['zoom'], overview, 15.5, small, 17.5, image];
}

function trimBuildingImage(id: string, img: HTMLImageElement | ImageBitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('House sprite canvas is unavailable');
  ctx.drawImage(img, 0, 0);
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
  const pixels = ctx.getImageData(left, top, w, h);
  canvas.width = w;
  canvas.height = h;
  ctx.putImageData(pixels, 0, 0);
  return { canvas, pixels };
}

function addDownsampledImage(map: Map, id: string, canvas: HTMLCanvasElement, maxWidth: number) {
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
export function addHouseImage(map: Map, id: string, img: HTMLImageElement | ImageBitmap) {
  const { canvas, pixels } = trimBuildingImage(id, img);
  addDownsampledImage(map, `${id}:overview`, canvas, 16);
  addDownsampledImage(map, `${id}:small`, canvas, IMAGE_WIDTH);
  map.addImage(id, pixels, { pixelRatio: canvas.width / IMAGE_WIDTH });
}
