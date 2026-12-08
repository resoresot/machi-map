import type { FeatureCollection, Point } from 'geojson';
import inaridani from '../../../../packages/map-style/inaridani-street-trees.json';
import arterial from '../../../../packages/map-style/arterial-street-trees.json';
import { METRES_PER_LAT, METRES_PER_LON } from './station-buildings';

type StreetTree = { v: 8; s: number; side: 'north' | 'south' | 'left' | 'right'; route?: string };
export const STREET_TREES: FeatureCollection<Point, StreetTree>['features'] = [
  ...(inaridani as FeatureCollection<Point, StreetTree>).features,
  ...(arterial as FeatureCollection<Point, StreetTree>).features,
];

export function streetTreeClearance([lon, lat]: number[], margin: number) {
  return STREET_TREES.every(({ geometry: { coordinates: [x, y] } }) =>
    Math.hypot((x - lon) * METRES_PER_LON, (y - lat) * METRES_PER_LAT) >= margin);
}
