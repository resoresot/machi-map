import yards from '../../../../packages/map-style/nursery-yards.json';
import type { MansionPoint } from './mansion-points';
import type { ExpressionSpecification, Map } from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import { geographicIconSize, groundMetresToPixels } from './geographic-size';

export const CAR_ASSET_IDS = [
  'deco.car.blue.v1',
  'deco.car.red.v1',
  'deco.car.yellow.v1',
  'deco.car.white.v1',
] as const;

export const EXTRA_MANSION_ASSET_IDS = [
  'deco.mansion.wide.v1',
  'deco.mansion.lshape.v1',
  'deco.mansion.low.v1',
] as const;

const IMAGE_WIDTH = 64;

/** Street-visible surface lots only. Counts and colors are illustrative. */
export const PARKING_CAR_SIZE = geographicIconSize(groundMetresToPixels(5.4) / IMAGE_WIDTH);

// 地理院タイル seamlessphoto z18 (目視推定、車の台数と色は装飾用。列の向きは配列の通り)
const surfaceLots = [
  { name: '東口南側、線路そばの地上平置き', coords: [
    [139.5218611, 35.4388025], [139.5219362, 35.4388025], [139.5220113, 35.4388025],
  ] },
  { name: '東口南側、道路沿いの地上平置き', coords: [
    [139.5222259, 35.4386277], [139.5222259, 35.4386933], [139.5222259, 35.4387588], [139.5222259, 35.4388244],
  ] },
  { name: '駅西・道路際の平置き', coords: [
    [139.5202625, 35.4390779], [139.5202625, 35.4390123], [139.5202625, 35.4389468],
  ] },
  { name: '北側大通り西沿い地上区画', coords: [
    [139.5257235, 35.4462234], [139.5257986, 35.4462234], [139.5258737, 35.4462234], [139.5259488, 35.4462234],
  ] },
  { name: '北側交差点北東の道路沿い', coords: [
    [139.5258898, 35.4447113], [139.5259166, 35.4447725], [139.5259434, 35.4448337], [139.5259702, 35.4448949],
  ] },
];

export const PARKING_CARS: FeatureCollection<Point, { v: number; surface: true; source: string }> = {
  type: 'FeatureCollection',
  features: surfaceLots.flatMap(({ name, coords }, row) => coords.map((coordinates, i) => ({
    type: 'Feature' as const,
    properties: { v: (row + i * 3) % CAR_ASSET_IDS.length, surface: true as const, source: name },
    geometry: { type: 'Point' as const, coordinates },
  }))),
};

export function carIcon(map: Map): ExpressionSpecification {
  const fallback = CAR_ASSET_IDS.find((id) => map.hasImage(id)) ?? CAR_ASSET_IDS[0];
  const pick = (index: number) => (map.hasImage(CAR_ASSET_IDS[index]) ? CAR_ASSET_IDS[index] : fallback);
  return ['match', ['get', 'v'], 0, pick(0), 1, pick(1), 2, pick(2), 3, pick(3), fallback];
}

export function mansionFeatures(points: MansionPoint[]): FeatureCollection<Point, { v: number; w: number; variant: number }> {
  return {
    type: 'FeatureCollection',
    features: points.map(([lon, lat, w, variant]) => ({
      type: 'Feature', properties: { v: 5, w, variant },
      geometry: { type: 'Point', coordinates: [lon, lat] },
    })),
  };
}

export const SHOGAKUKAN_ASSET_ID = 'deco.nursery.shogakukan.v1';

const BRIDGE_ID = 'deco.playground.naeba-bridge.v1';
const bridge = yards.find(yard => yard.id === 'ryokuen-naeba-nursery')!.artwork!;

export const NURSERY_SCHOOL_ASSET_IDS = [
  BRIDGE_ID,
  'deco.nursery.naeba.v1',
  'deco.nursery.naeba-baby.v1',
  SHOGAKUKAN_ASSET_ID,
  'deco.nursery.kashiwa.v1',
  'deco.nursery.rumbiny.v1',
  'deco.school.ferris.v1',
  'deco.school.ryokuen-gakuen.v1',
] as const;

export const NURSERY_SCHOOL_FEATURES: FeatureCollection<Point, { id: string; w: number }> = {
  type: 'FeatureCollection',
  features: [
    // 緑園なえば保育園 本園
    { type: 'Feature', properties: { id: 'deco.nursery.naeba.v1', w: 32 }, geometry: { type: 'Point', coordinates: [139.526669, 35.440145] } },
    // The facility label uses only deco.nursery.* buildings as anchors.
    { type: 'Feature', properties: { id: BRIDGE_ID, w: bridge.widthMetres }, geometry: { type: 'Point', coordinates: bridge.position } },
    // 緑園なえば保育園 あかちゃんのいえ
    { type: 'Feature', properties: { id: 'deco.nursery.naeba-baby.v1', w: 22 }, geometry: { type: 'Point', coordinates: [139.527278, 35.440887] } },
    // 小学館アカデミーりょくえんとし保育園
    { type: 'Feature', properties: { id: 'deco.nursery.shogakukan.v1', w: 25 }, geometry: { type: 'Point', coordinates: [139.520593, 35.438379] } },
    // 柏保育園
    { type: 'Feature', properties: { id: 'deco.nursery.kashiwa.v1', w: 32 }, geometry: { type: 'Point', coordinates: [139.524289, 35.449767] } },
    // 横浜ルンビニー保育園
    { type: 'Feature', properties: { id: 'deco.nursery.rumbiny.v1', w: 34 }, geometry: { type: 'Point', coordinates: [139.513239, 35.43576] } },
    // フェリス女学院大学 緑園キャンパス（1・4・5号館・チャペル・CLA棟の実敷地中心）
    { type: 'Feature', properties: { id: 'deco.school.ferris.v1', w: 72 }, geometry: { type: 'Point', coordinates: [139.52522, 35.43832] } },
    // 横浜市立緑園学園
    { type: 'Feature', properties: { id: 'deco.school.ryokuen-gakuen.v1', w: 70 }, geometry: { type: 'Point', coordinates: [139.526632, 35.443932] } },
  ],
};

export const NURSERY_SCHOOL_SIZE = geographicIconSize(['*', ['get', 'w'], groundMetresToPixels(1) / IMAGE_WIDTH]);

export function nurseryDisplayIcon(map: Map): ExpressionSpecification {
  // Keep the requested building ID during retries so styleimagemissing requests its own art.
  const full: ExpressionSpecification = ['get', 'id'];
  const medium: ExpressionSpecification = ['concat', full, ':medium'];
  const small: ExpressionSpecification = ['concat', full, ':small'];
  const school: ExpressionSpecification = ['in', ['get', 'id'], ['literal', ['deco.school.ferris.v1', 'deco.school.ryokuen-gakuen.v1']]];
  const detailed = SHOGAKUKAN_ASSET_ID + ':128';
  const shogakukan: ExpressionSpecification = ['==', ['get', 'id'], SHOGAKUKAN_ASSET_ID];
  const overview: ExpressionSpecification = ['case', school, medium, small];
  return ['step', ['zoom'], overview,
    // Symbol layout is evaluated at the tile zoom (16 at camera zoom 16.46).
    16, map.hasImage(detailed) ? ['case', shogakukan, detailed, overview] : overview,
    17, ['case', school, full, medium], 18.75, full];
}
