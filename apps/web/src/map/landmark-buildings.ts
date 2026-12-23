import type { FeatureCollection, Point } from 'geojson';
import type * as maplibregl from 'maplibre-gl';
import stationBuildings from '../../../../packages/map-style/station-buildings.json';
import sceneryLandmarks from '../../../../packages/map-style/scenery-landmarks.json';
import { geographicIconSize, groundMetresToPixels } from './geographic-size';
import type { SeasonMode } from '../lib/season';
import { PAINTED_BUILDINGS, seasonalBuildingId } from './houses';
import type { Position } from './terrain';

const IMAGE_WIDTH = 64;

const SLUG: Record<string, string> = {
  XYSTUS: 'xystus',
  PRADO: 'prado',
  AMNIS: 'amnis',
  ARCUS: 'arcus',
  OBERISK: 'oberisk',
  LOGGIA: 'loggia',
  'G・F': 'gf',
  '相鉄ライフ緑園都市': 'sotetsu-life',
  '緑園アーバンプラザ': 'urban-plaza',
  'ガスト 緑園都市店': 'gusto',
};

export const KEPT_3D_LANDMARK_IDS = new Set([
  'sunstage-east-community-centre',
  'sunstage-west-management-centre',
]);

type RingPoint = readonly number[];

function ringMetrics(ring: readonly RingPoint[]): { center: Position; spanM: number } {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of ring) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  const lonM = (maxLon - minLon) * 90700;
  const latM = (maxLat - minLat) * 110540;
  return {
    center: [(minLon + maxLon) / 2, (minLat + maxLat) / 2],
    spanM: Math.max(lonM, latM),
  };
}

type BuildingSpriteFeature = {
  id: string;
  assetId: string;
  name: string;
  center: Position;
  widthM: number;
};

const items: BuildingSpriteFeature[] = [];

// addHouseImage trims transparent margins, so these widths describe the painted outline.
const westMinimum: Record<string, number> = { amnis: 29, 'green-hills-ogawa': 34, prado: 32 };

for (const b of stationBuildings as unknown as Array<{ name: string; osmId: number; parts: Array<{ ring: RingPoint[] }> }>) {
  const slug = SLUG[b.name];
  if (!slug) continue;
  const allPts = b.parts.flatMap((p) => p.ring);
  const { center, spanM } = ringMetrics(allPts);
  const widthM = slug === 'loggia' ? 16.4
    : Math.max(westMinimum[slug] ?? 18, Math.min(slug === 'sotetsu-life' ? 54 : 48, spanM * 0.88));
  items.push({ id: slug, assetId: `building.${slug}.v1`, name: b.name, center, widthM });
}

for (const lm of sceneryLandmarks as unknown as Array<{ id: string; name: string; ring: RingPoint[] }>) {
  if (KEPT_3D_LANDMARK_IDS.has(lm.id)) continue;
  const { center, spanM } = ringMetrics(lm.ring);
  items.push({ id: lm.id, assetId: `building.${lm.id}.v1`, name: lm.name, center, widthM: lm.id === 'gardens-court-ryokuentoshi' ? 62 :
    lm.id === 'bonheur-ryokuen' ? 32 : Math.max(westMinimum[lm.id] ?? 18, Math.min(52, spanM * 0.91)) });
}

export const LANDMARK_BUILDING_ASSET_IDS: readonly string[] = items.map((item) => item.assetId);

export const LANDMARK_BUILDING_FEATURES: FeatureCollection<Point, { assetId: string; w: number; name: string }> = {
  type: 'FeatureCollection',
  features: items.map((item) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: item.center },
    properties: { assetId: item.assetId, w: Number(item.widthM.toFixed(1)), name: item.name },
  })),
};

export const LANDMARK_BUILDING_SIZE: maplibregl.ExpressionSpecification =
  geographicIconSize(['*', ['get', 'w'], groundMetresToPixels(1) / IMAGE_WIDTH]);

// MapLibre scales icon-offset by icon-size in the viewport-aligned sprite frame.
export const LANDMARK_OFFSET: maplibregl.ExpressionSpecification = [
  'case', ['==', ['get', 'assetId'], 'building.gardens-court-ryokuentoshi.v1'],
  ['literal', [0, 18 * IMAGE_WIDTH / 62]],
  // Anchor at the central entrance. The projecting east roof extends past the facade.
  ['==', ['get', 'assetId'], 'building.amnis.v1'], ['literal', [-2.1 * IMAGE_WIDTH / westMinimum.amnis, 0]],
  ['literal', [0, 0]],
];

const stationFacades = new Set([
  'building.amnis.v1', 'building.gf.v1',
  'building.obelisk-loggia-middle.v1', 'building.loggia.v1', 'building.ryokuen-east-loggia-south.v1',
]);

export function landmarkBuildingIcon(map: maplibregl.Map, season: SeasonMode = 'normal'): maplibregl.ExpressionSpecification {
  const loaded = LANDMARK_BUILDING_FEATURES.features.filter(({ properties }) => PAINTED_BUILDINGS.includes(properties.assetId) || map.hasImage(properties.assetId));
  if (!loaded.length) return ['literal', ''];
  // Layout evaluates at integer tile zoom. Keep the detailed station facades
  // sharp through the upper end of the zoom-16 tile bucket.
  const match = (zoom: number, minMedium = false): maplibregl.ExpressionSpecification => {
    const [first, image, ...rest] = loaded.flatMap(({ properties: { assetId, w } }) => {
      const pixels = groundMetresToPixels(w, zoom);
      const id = seasonalBuildingId(assetId, season);
      const needsMedium = minMedium && stationFacades.has(assetId);
      const cut = pixels <= 32 && !needsMedium ? id + ':small' : pixels <= 94 ? id + ':medium' : id;
      return [assetId, PAINTED_BUILDINGS.includes(assetId) || map.hasImage(cut) ? cut : id];
    });
    return ['match', ['get', 'assetId'], first, image, ...rest, ''];
  };
  return ['step', ['zoom'], match(16), 16, match(16, true), 16.8, match(17, true), 17.8, match(18), 18.6, match(19)];
}
