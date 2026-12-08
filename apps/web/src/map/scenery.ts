import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { SeasonMode } from '../lib/season';
import { SCENERY_ORIGIN, SUNSTAGE_BLOCKS, selectedCampusFootprints, type CampusFootprints, type HousePoints } from './building-mesh';
import { geographicIconSize, groundMetresToPixels } from './geographic-size';
import { METRES_PER_LAT, METRES_PER_LON, RETAIL_BUILDINGS, STATION_BUILDINGS } from './station-buildings';
import type { Position } from './terrain';
import sceneryLandmarks from '../../../../packages/map-style/scenery-landmarks.json';

export const TREE_IDS = ['deco.tree.round.v2', 'deco.tree.tall.v2', 'deco.tree.sakura.v2', 'deco.tree.shrub.v2'];
export const HERO_TREE_ID = 'deco.tree.xmas.hero.v2';
export const STREET_TREE_ID = 'deco.tree.street.v1';
export const SCENERY_IDS = [...TREE_IDS, HERO_TREE_ID, STREET_TREE_ID];
export const WINTER_TREE_IDS = SCENERY_IDS.map((id) => `${id}.christmas`);
export const LEGACY_SCENERY_IDS: Record<string, string> = {
  'deco.tree.round.v2': 'deco.tree.round.v1',
  'deco.tree.tall.v2': 'deco.tree.tall.v1',
  'deco.tree.sakura.v2': 'deco.tree.sakura.v1',
  'deco.tree.shrub.v2': 'deco.tree.shrub.v1',
  'deco.tree.xmas.hero.v2': 'deco.tree.xmas.hero.v1',
};

export function availableScenery(map: Pick<MapLibreMap, 'hasImage'>, id: string): string {
  const legacy = LEGACY_SCENERY_IDS[id];
  return !map.hasImage(id) && legacy && map.hasImage(legacy) ? legacy : id;
}

export function availableTreeImage(map: Pick<MapLibreMap, 'hasImage'>, id: string, mode: SeasonMode): string {
  const winter = `${id}.christmas`;
  return mode === 'christmas' && map.hasImage(winter) ? winter : availableScenery(map, id);
}

const REFERENCE_ZOOM = 16.2;
const SPRITE_RASTER_ZOOM = 18;
const SCENERY_RASTER_SCALE = 2 ** (SPRITE_RASTER_ZOOM - REFERENCE_ZOOM);
// Street-tree crowns measure roughly 5–7 m on the aerial reference. The sprite's
// visible crown spans 76 pixels at 2x, and individual trees keep their own size factor.
export const STREET_TREE_SCALE = groundMetresToPixels(6.4, REFERENCE_ZOOM) / 38;
export const TREE_SCALE = 0.25;
export const HERO_TREE_SCALE = 0.34;
export const HERO_TREE_CLEARANCE = 30;

export function buildingClearance(houses: HousePoints, campuses?: CampusFootprints) {
  const metres = ([lon, lat]: number[]): Position =>
    [(lon - SCENERY_ORIGIN[0]) * METRES_PER_LON, (lat - SCENERY_ORIGIN[1]) * METRES_PER_LAT];
  const rings = houses.features.flatMap(({ geometry, properties }) => {
    if (properties.lod !== 'detail') return [];
    const [x, y] = metres(geometry.coordinates);
    const radius = (properties.w ?? 12) / 2;
    return [[[x - radius, y - radius], [x + radius, y - radius], [x + radius, y + radius], [x - radius, y + radius]] as Position[]];
  });
  for (const { lon, lat, g } of SUNSTAGE_BLOCKS) {
    const [x, y] = metres([lon, lat]);
    rings.push(g.map(([u, v]) => [x + u, y + v]));
  }
  for (const { id, ring } of sceneryLandmarks) {
    if (id.startsWith('sunstage-')) rings.push(ring.map(metres));
  }
  for (const building of [...STATION_BUILDINGS, ...RETAIL_BUILDINGS]) {
    for (const { ring } of building.parts) rings.push(ring.map(metres));
  }
  for (const { geometry } of selectedCampusFootprints(campuses)) {
    rings.push(geometry.coordinates[0].slice(0, -1).map(metres));
  }
  const footprints = rings.map((ring) => ({
    ring,
    west: Math.min(...ring.map(([x]) => x)), east: Math.max(...ring.map(([x]) => x)),
    south: Math.min(...ring.map(([, y]) => y)), north: Math.max(...ring.map(([, y]) => y)),
  }));
  const tileSize = 64;
  const tiles = new Map<string, typeof footprints>();
  for (const footprint of footprints) {
    for (let x = Math.floor(footprint.west / tileSize); x <= Math.floor(footprint.east / tileSize); x++) {
      for (let y = Math.floor(footprint.south / tileSize); y <= Math.floor(footprint.north / tileSize); y++) {
        const key = `${x},${y}`;
        const tile = tiles.get(key) ?? [];
        tile.push(footprint);
        tiles.set(key, tile);
      }
    }
  }
  return (position: number[], margin: number) => {
    const [x, y] = metres(position);
    const nearby = new Set<typeof footprints[number]>();
    for (let i = Math.floor((x - margin) / tileSize); i <= Math.floor((x + margin) / tileSize); i++) {
      for (let j = Math.floor((y - margin) / tileSize); j <= Math.floor((y + margin) / tileSize); j++) {
        for (const footprint of tiles.get(`${i},${j}`) ?? []) nearby.add(footprint);
      }
    }
    for (const { ring, west, east, south, north } of nearby) {
      if (x < west - margin || x > east + margin || y < south - margin || y > north + margin) continue;
      let inside = false;
      for (const [i, [u, v]] of ring.entries()) {
        const [a, b] = ring[(i + 1) % ring.length];
        const dx = a - u, dy = b - v;
        const lengthSquared = dx * dx + dy * dy;
        const fraction = lengthSquared ? Math.max(0, Math.min(1, ((x - u) * dx + (y - v) * dy) / lengthSquared)) : 0;
        if (Math.hypot(x - u - fraction * dx, y - v - fraction * dy) < margin) return false;
        if ((v > y) !== (b > y) && x < u + dx * (y - v) / dy) inside = !inside;
      }
      if (inside) return false;
    }
    return true;
  };
}

export const sceneryIconSize = (scale: number): ExpressionSpecification =>
  geographicIconSize(['*', scale, ['get', 's']], REFERENCE_ZOOM);

export const RESIDENTIAL_TREE_SIZE = sceneryIconSize(0.21);

export function sceneryRasterSize(width: number, height: number, pixelRatio: number, targetScale: number) {
  const rasterWidth = Math.min(width, Math.max(1, Math.round(2 * width / pixelRatio * targetScale)));
  const widthScale = rasterWidth / width;
  return {
    width: rasterWidth,
    height: Math.max(1, Math.round(height * widthScale)),
    pixelRatio: pixelRatio * widthScale,
  };
}

type LoadedSprite = ImageBitmap | HTMLImageElement;

function spriteContext(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Sprite canvas is unavailable');
  return context;
}

function downsampleSprite(source: LoadedSprite | HTMLCanvasElement, width: number, height: number) {
  // Halve large inputs before the final pass so small outlines survive minification.
  do {
    const context = spriteContext(
      Math.max(width, Math.floor(source.width / 2)),
      Math.max(height, Math.floor(source.height / 2)),
    );
    const { canvas } = context;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    if (canvas.width === width && canvas.height === height) return context.getImageData(0, 0, width, height);
    source = canvas;
  } while (true);
}

export function addSceneryImage(map: MapLibreMap, id: string, image: LoadedSprite, isHero: boolean) {
  // Yard trees share their images with the main greenery layer. Use the larger scale.
  let scale = TREE_SCALE;
  if (isHero) scale = HERO_TREE_SCALE;
  else if (id.replace(/\.christmas$/, '') === STREET_TREE_ID) scale = STREET_TREE_SCALE;
  const { width, height, pixelRatio } = sceneryRasterSize(image.width, image.height, 2, scale * SCENERY_RASTER_SCALE);
  const raster = downsampleSprite(image, width, height);
  map.addImage(id, raster, { pixelRatio });
}
