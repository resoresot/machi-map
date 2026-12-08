import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { FeatureCollection, Point } from 'geojson';
import type { CampusFootprints, HousePoints } from '../apps/web/src/map/building-mesh';
import { writeHouseTiles } from './build-house-tiles';
import { buildingClearance, HERO_TREE_CLEARANCE } from '../apps/web/src/map/scenery';

import { shikiTreeClearance } from '../apps/web/src/map/shiki-corridor';
import { landmarkTreeClearance } from '../apps/web/src/map/landmark-trees';
import { stationTreeClearance } from '../apps/web/src/map/station-trees';
import { STREET_TREES, streetTreeClearance } from '../apps/web/src/map/street-trees';

const data = new URL('../apps/web/public/data/', import.meta.url);
const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, data), 'utf8'));
const write = (name: string, features: unknown) => {
  writeFileSync(new URL(`scenery/${name}.geojson`, data), JSON.stringify(features) + '\n');
};

mkdirSync(new URL('scenery/', data), { recursive: true });
const houses = read<HousePoints>('houses.geojson');
writeHouseTiles(houses, new URL('scenery/house-tiles/', data));
const clears = buildingClearance(houses, read<CampusFootprints>('campus_buildings.geojson'));
for (const lod of ['coarse', 'medium', 'detail']) {
  const features = houses.features.filter(({ properties }) => properties.lod === lod);
  if (!features.length) throw new Error(`Missing house tier: ${lod}`);
  write(`houses-${lod}`, { ...houses, features });
}

const residentialTrees = houses.features.filter(({ geometry, properties }) =>
  [3, 4].includes(properties.v) && clears(geometry.coordinates, 7) && shikiTreeClearance(geometry.coordinates, 5) &&
  landmarkTreeClearance(geometry.coordinates, 3) && stationTreeClearance(geometry.coordinates, 3) && streetTreeClearance(geometry.coordinates, 5));
write('residential-trees', { ...houses, features: [...residentialTrees, ...STREET_TREES] });
for (const [name, clearance] of [['greenery', 7], ['xmas_trees', HERO_TREE_CLEARANCE]] as const) {
  const trees = read<FeatureCollection<Point>>(`${name}.geojson`);
  write(name, { ...trees, features: trees.features.filter(({ geometry }) => clears(geometry.coordinates, clearance) &&
    shikiTreeClearance(geometry.coordinates, clearance) && landmarkTreeClearance(geometry.coordinates, 3) &&
    stationTreeClearance(geometry.coordinates, 3) && streetTreeClearance(geometry.coordinates, clearance)) });
}
