import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';
import data from '../../../../packages/map-style/station-trees.json';
import { METRES_PER_LAT, METRES_PER_LON } from './station-buildings';

type StationTree = { diameter: number; v: 0 | 2; species?: string };
export const STATION_TREES = { type: 'FeatureCollection', features: data.features } as FeatureCollection<Point, StationTree>;
export const STATION_EAST_ISLAND = data.eastIsland as Feature<Polygon>;

export function stationTreeClearance([lon, lat]: number[], margin: number) {
  return STATION_TREES.features.every(({ geometry, properties }) => {
    const [x, y] = geometry.coordinates;
    return Math.hypot((x - lon) * METRES_PER_LON, (y - lat) * METRES_PER_LAT) >= properties.diameter / 2 + margin;
  });
}
