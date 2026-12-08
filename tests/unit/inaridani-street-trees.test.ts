import { readFileSync } from 'node:fs';
import type { FeatureCollection, Point } from 'geojson';
import { describe, expect, it } from 'vitest';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const street = read<{ streets: { way: number; line: [number, number][] }[] }>('data/raw/osm/streets_20261204.json')
  .streets.find(({ way }) => way === 236058756)!.line;
const basin = read<{ elements: { id: number; geometry: { lon: number; lat: number }[] }[] }>('data/raw/osm/lines_20261201.json')
  .elements.find(({ id }) => id === 166488976)!.geometry;
const sceneryTrees = read<FeatureCollection<Point, { v: number; route?: string }>>('apps/web/public/data/scenery/residential-trees.geojson').features;
const trees = sceneryTrees.filter(({ properties }) => properties.v === 8 && !properties.route).map(({ geometry }) => geometry.coordinates);

function distanceToRoad([lon, lat]: number[]) {
  const projections = street.slice(1).map(([toLon, toLat], index) => {
    const [fromLon, fromLat] = street[index];
    const x = (lon - fromLon) * 90700, y = (lat - fromLat) * 110540;
    const dx = (toLon - fromLon) * 90700, dy = (toLat - fromLat) * 110540;
    const fraction = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy)));
    return { distance: Math.hypot(x - fraction * dx, y - fraction * dy), side: Math.sign(dx * y - dy * x) };
  });
  return projections.reduce((closest, candidate) => candidate.distance < closest.distance ? candidate : closest);
}

function insideBasin([lon, lat]: number[]) {
  return basin.slice(1).reduce((inside, point, i) => {
    const start = basin[i];
    if ((start.lat > lat) === (point.lat > lat)) return inside;
    return lon < start.lon + (point.lon - start.lon) * (lat - start.lat) / (point.lat - start.lat) ? !inside : inside;
  }, false);
}

describe('the street trees south of Inaridani Park', () => {
  it('places the tree trunks at the two edges of the street, including the bend towards Ferris', () => {
    for (const side of [-1, 1]) {
      const row = trees.filter((tree) => distanceToRoad(tree).side === side).sort(([a], [b]) => a - b);
      expect(row.length).toBeGreaterThan(20);
      expect(row[0][0]).toBeLessThan(139.5202);
      expect(row.at(-1)![0]).toBeGreaterThan(139.52493);
      expect(row.at(-1)![0]).toBeLessThan(139.52506);
      for (const tree of row) {
        // The surveyed curb changes width and OSM's road axis is simplified through the bend.
        expect(distanceToRoad(tree).distance).toBeGreaterThan(1.7);
        expect(distanceToRoad(tree).distance).toBeLessThan(6.5);
      }
      for (let i = 1; i < row.length; i++) {
        expect((row[i][0] - row[i - 1][0]) * 90700).toBeLessThan(30);
      }
    }
  });

  it('uses independently traced planting positions on each side', () => {
    const north = trees.filter((tree) => distanceToRoad(tree).side === 1);
    const south = trees.filter((tree) => distanceToRoad(tree).side === -1);
    expect(north).toHaveLength(46);
    expect(south).toHaveLength(45);
    expect(new Set(trees.map(([lon, lat]) => `${lon},${lat}`)).size).toBe(trees.length);
  });

  it('includes both sections of the main road and its east–west connections in the normal map data', () => {
    const arterial = sceneryTrees.filter(({ properties }) => properties.v === 8 && properties.route);
    expect(arterial.length).toBeGreaterThan(150);
    const routes = new Set(arterial.map(({ properties }) => properties.route));
    for (const route of ['main-n', 'main-s', 'station-east', 'station-front', 'loop', 'west']) {
      expect(routes.has(route)).toBe(true);
    }
  });

  it('keeps street trees out of the detention basin and its west-facing access from the road', () => {
    expect(trees).not.toHaveLength(0);
    expect(trees.filter(insideBasin)).toEqual([]);
    expect(trees.filter(([x, y]) => Math.abs(x - 139.520385) * 90700 < 5.5 && y > 35.4362033)).toEqual([]);
  });
});
