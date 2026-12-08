import { readFileSync } from 'node:fs';
import type { FeatureCollection, LineString } from 'geojson';
import { describe, expect, it } from 'vitest';
import data from '../../packages/map-style/shiki-corridor.json';
import shikiSpot from '../../data/spots/shiki-no-michi.json';
import { lookoutPosition, SHIKI_BRICK_BRIDGE, SHIKI_CROSSING_LINES, SHIKI_LOOKOUT_FOOTPRINT, SHIKI_RAIL_PORTAL, SHIKI_TREES, shikiTreeClearance } from '../../apps/web/src/map/shiki-corridor';
import { shikiBrickBridge, shikiRailPortal } from '../../apps/web/src/map/shiki-structures';
import { METRES_PER_LAT, METRES_PER_LON } from '../../apps/web/src/map/station-buildings';
import { sampleHeightGrid, TERRAIN_EXAGGERATION, type Position } from '../../apps/web/src/map/terrain';

function read<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
}

const promenade = read<FeatureCollection<LineString>>('apps/web/public/data/shiki.geojson');
const featuresFor = (group: string) => SHIKI_TREES.features.filter(({ properties }) => properties.group === group);
const metres = ([lon, lat]: number[], [originLon, originLat]: number[]) =>
  [(lon - originLon) * METRES_PER_LON, (lat - originLat) * METRES_PER_LAT];

function sideOfPath(position: number[], osmWay: number) {
  const points = promenade.features.find(({ id }) => id === osmWay)!.geometry.coordinates;
  const segments = points.slice(1).map((endpoint, index) => {
    const start = points[index];
    const [dx, dy] = metres(endpoint, start);
    const [x, y] = metres(position, start);
    const length = Math.hypot(dx, dy);
    const projected = Math.max(0, Math.min(1, (x * dx + y * dy) / length ** 2));
    return { side: Math.sign(x * dy - y * dx), distance: Math.hypot(x - projected * dx, y - projected * dy) };
  });
  return segments.reduce((nearest, segment) => segment.distance < nearest.distance ? segment : nearest);
}

describe('Shiki-no-Michi corridor', () => {
  it('joins the recorded station approach, arch passage and northern promenade', () => {
    const { features } = read<FeatureCollection<LineString, { underpass: boolean; steps: boolean; approach: boolean }>>('apps/web/public/data/shiki.geojson');
    const route = [197724678, 810480562, '810480562-promenade', 166701047, 166701051, 166701057, 166705841, 166705843, 166705855, 166705871, 166705845]
      .map((id) => features.find((feature) => feature.id === id)!);
    expect(route.every(Boolean)).toBe(true);
    route.slice(1).forEach(({ geometry }, i) => {
      expect(route[i].geometry.coordinates.at(-1)).toEqual(geometry.coordinates[0]);
    });
    expect(features.filter(({ properties }) => properties.underpass).map(({ id }) => id))
      .toEqual([166701057, 166705841]);
    expect(route.filter(({ properties }) => properties.approach)).toHaveLength(2);
    expect(route[2].geometry.coordinates[0][1]).toBeCloseTo(SHIKI_RAIL_PORTAL.coordinate[1], 6);
    expect(features.filter(({ properties }) => properties.steps)).toHaveLength(2);
    const crossing = SHIKI_CROSSING_LINES.features.find(({ properties }) => properties.kind === 'underpass')!;
    expect(crossing.geometry.coordinates).toEqual([
      ...route[5].geometry.coordinates, ...route[6].geometry.coordinates.slice(1),
    ]);
    expect(crossing.geometry.coordinates.at(0)).toEqual(route[4].geometry.coordinates.at(-1));
    expect(crossing.geometry.coordinates.at(-1)).toEqual(route[7].geometry.coordinates.at(0));
  });

  it('aligns the railway mouth with both OSM surface-to-tunnel transitions', () => {
    const { features } = read<FeatureCollection<LineString, { osm?: number; kind: string }>>('apps/web/public/data/rail.geojson');
    const trackEndpoints = [145522638, 145522639].map((id) =>
      features.find(({ properties }) => properties.osm === id)!.geometry.coordinates.at(-1));
    expect(trackEndpoints).toEqual(data.railPortal.trackEndpoints);
    SHIKI_RAIL_PORTAL.coordinate.forEach((coordinate, axis) => {
      expect(Math.abs(coordinate - (trackEndpoints[0]![axis] + trackEndpoints[1]![axis]) / 2)).toBeLessThan(1e-7);
    });
  });

  it('puts the train lookout over the tunnel, with its open plaza edge facing the station', () => {
    const { features } = SHIKI_LOOKOUT_FOOTPRINT;
    const paving = features.find(({ properties }) => properties.kind === 'paving')!;
    const fence = features.find(({ properties }) => properties.kind === 'fence')!;
    const pavingFloor = Math.min(...paving.geometry.coordinates[0].map(([, lat]) => lat));
    expect(fence.geometry.coordinates.every(([, lat]) => lat < pavingFloor)).toBe(true);
    expect(Math.abs(pavingFloor - SHIKI_RAIL_PORTAL.coordinate[1]) * METRES_PER_LAT).toBeLessThan(9);
    expect(paving.geometry.coordinates[0][0]).toEqual(paving.geometry.coordinates[0].at(-1));
    expect(shikiTreeClearance(lookoutPosition([0, 10]), 5)).toBe(false);
  });

  it('ends the approach ginkgos on the Sun Stage side near the railway mouth', () => {
    const trees = featuresFor('station-rows').filter(({ properties }) => properties.species === 'ginkgo');
    const end = trees.reduce((north, tree) => north.geometry.coordinates[1] > tree.geometry.coordinates[1] ? north : tree);
    const coordinates = end.geometry.coordinates;
    const [east, north] = metres(coordinates, SHIKI_RAIL_PORTAL.coordinate);
    expect(north).toBeLessThan(0);
    expect(Math.hypot(east, north)).toBeLessThan(17);
    expect(sideOfPath(coordinates, 810480562).side).toBe(1);
    expect(sideOfPath(coordinates, 810480562).distance).toBeGreaterThan(2.5);
  });

  it('models a deck above an open pedestrian arch and a separate railway mouth', () => {
    const arch = shikiBrickBridge();
    const portal = shikiRailPortal();
    expect(portal.anchor[1]).toBeLessThan(arch.anchor[1]);
    expect(arch.faces.every(({ vertices }) => vertices.every(([x, y, z]) => Number.isFinite(x + y + z)))).toBe(true);
    for (const [lon, lat] of [SHIKI_BRICK_BRIDGE.walkway[0], SHIKI_BRICK_BRIDGE.walkway.at(-1)!]) {
      const east = (lon - arch.anchor[0]) * METRES_PER_LON;
      const north = (lat - arch.anchor[1]) * METRES_PER_LAT;
      const x = east * Math.cos(arch.angle) + north * Math.sin(arch.angle);
      const y = north * Math.cos(arch.angle) - east * Math.sin(arch.angle);
      const jambs = arch.faces.filter(({ vertices }) =>
        vertices.every(([, along]) => Math.abs(along - y) < 0.01))
        .flatMap(({ vertices }) => vertices.filter(([, , z]) => z < 0));
      expect(jambs.length).toBeGreaterThan(0);
      const left = Math.max(...jambs.filter(([across]) => across < x).map(([across]) => across));
      const right = Math.min(...jambs.filter(([across]) => across > x).map(([across]) => across));
      expect((left + right) / 2).toBeCloseTo(x, 2);
      expect(right - left).toBeGreaterThan(5);
    }
  });

  it('places the four zelkovas on the lower pedestrian approaches beside both mouths of the arch', () => {
    const zelkovas = featuresFor('arch');
    expect(zelkovas.map(({ properties }) => properties.species)).toEqual(Array(4).fill('zelkova'));
    const bridge = shikiBrickBridge();
    const grid = new Uint8Array(readFileSync(new URL('../../apps/web/public/dem/grid.bin', import.meta.url))).buffer;
    const heightAt = sampleHeightGrid(read('apps/web/public/dem/grid.json'), grid);
    const deck = Math.max(...bridge.faces.filter(({ vertices }) => vertices.every(([, , z]) => z === vertices[0][2]))
      .map(({ vertices }) => vertices[0][2]));
    const roadHeight = heightAt(bridge.anchor) * TERRAIN_EXAGGERATION + deck;
    const [southMouth, , northMouth] = SHIKI_BRICK_BRIDGE.walkway;
    for (const [mouth, way, direction] of [[southMouth, 166701051, -1], [northMouth, 166705843, 1]] as const) {
      const pair = zelkovas.filter(({ geometry }) => (geometry.coordinates[1] - mouth[1]) * direction > 0);
      expect(pair).toHaveLength(2);
      const shoulders = pair.map(({ geometry: { coordinates } }) => {
        expect(Math.hypot(...metres(coordinates, mouth))).toBeLessThan(7);
        expect(roadHeight - heightAt(coordinates as Position) * TERRAIN_EXAGGERATION).toBeGreaterThan(2);
        const { side, distance } = sideOfPath(coordinates, way);
        expect(distance).toBeGreaterThan(3);
        return side;
      });
      expect(shoulders.sort()).toEqual([-1, 1]);
    }
  });

  it('keeps the existing tree species at the maple and ginkgo crossings', () => {
    expect(featuresFor('access-ginkgo').map(({ properties }) => properties.species)).toEqual(Array(4).fill('ginkgo'));
    const maples = featuresFor('access-maples');
    const [lon, lat] = data.crossings.maple;
    expect(maples.map(({ geometry: { coordinates: [x, y] }, properties }) =>
      [Math.sign(x - lon), Math.sign(y - lat), properties.species]))
      .toEqual([[-1, 1, 'maple'], [1, -1, 'maple']]);
    expect(shikiTreeClearance(maples[0].geometry.coordinates, 1)).toBe(false);
  });

  it('keeps the crossing trees off adjacent residential roofs', () => {
    const survey = read<{ elements: { id: number; geometry?: { lon: number; lat: number }[] }[] }>('data/raw/osm/buildings_20261202.json');
    for (const [group, building] of [['access-maples', 908422888], ['access-ginkgo', 908422911]] as const) {
      const ring = survey.elements.find(({ id }) => id === building)!.geometry!;
      for (const { geometry: { coordinates: [x, y] } } of featuresFor(group)) {
        const crossings = ring.slice(1).filter(({ lon, lat }, i) => {
          const previous = ring[i];
          return (previous.lat > y) !== (lat > y) && x < previous.lon + (lon - previous.lon) * (y - previous.lat) / (lat - previous.lat);
        });
        expect(crossings.length % 2).toBe(0);
      }
    }
  });

  it('places three metasequoias along the centre of the promenade beside Sugodai', () => {
    const metasequoias = featuresFor('sugodai');
    expect(metasequoias.map(({ properties }) => properties.species)).toEqual(Array(3).fill('metasequoia'));
    for (const { geometry: { coordinates } } of metasequoias) {
      expect(sideOfPath(coordinates, 166705871).distance).toBeLessThan(0.5);
    }
  });

  it('plants the northern cherries along both banks of the walkway', () => {
    const sides = featuresFor('north-entrance').map(({ geometry, properties }) => {
      expect(properties.species).toBe('sakura');
      const { side, distance } = sideOfPath(geometry.coordinates, 166705845);
      expect(distance).toBeGreaterThan(2);
      expect(distance).toBeLessThan(7);
      return side;
    });
    expect(sides.filter((side) => side < 0).length).toBeGreaterThan(1);
    expect(sides.filter((side) => side > 0).length).toBeGreaterThan(1);
  });

  it('continues the double cherry row along Sun Stage on both sides of the map icon', () => {
    const icon = shikiSpot.spot.position.value;
    const doubleCherries = featuresFor('sunstage-west-cherries');
    for (const { geometry: { coordinates }, properties } of doubleCherries) {
      expect(properties.species).toBe('yaezakura');
      expect(sideOfPath(coordinates, 166701047).side).toBe(1);
      expect(Math.hypot(...metres(coordinates, icon))).toBeLessThan(45);
    }
    expect(doubleCherries.filter(({ geometry }) => geometry.coordinates[1] > icon[1]).length).toBeGreaterThan(1);
    expect(doubleCherries.filter(({ geometry }) => geometry.coordinates[1] < icon[1]).length).toBeGreaterThan(1);
    expect(SHIKI_TREES.features.every(({ properties }) => properties.placement === 'approximate')).toBe(true);
  });
});
