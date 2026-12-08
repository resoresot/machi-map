import { readFileSync } from 'node:fs';
import { MercatorCoordinate } from 'maplibre-gl';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { samplesAlong, trackElevation, viaductGround, VIADUCT_DECK_OFFSET, type RailData } from '../../apps/web/src/map/rail';
import { buildingSpotAnchors, fixedPinDiameter } from '../../apps/web/src/map/spot-anchors';
import { STATION_FLOOR_METRES } from '../../apps/web/src/map/station-buildings';
import { STATION_FLOOR_METRES } from '../../apps/web/src/map/station-buildings';
import { sampleHeightGrid, TERRAIN_EXAGGERATION, type Position } from '../../apps/web/src/map/terrain';

const fromRoot = (path: string) => new URL(`../../${path}`, import.meta.url);
const park: Position = [139.5347981, 35.4507033];
const station: Position = [139.5218816, 35.4394435];

async function terrainTiles() {
  const meta = JSON.parse(readFileSync(fromRoot('apps/web/public/dem/grid.json'), 'utf8'));
  const { zoom, bounds: [west, north, east, south] } = meta;
  const addresses: [number, number][] = [];
  for (let x = west; x < east; x++) for (let y = north; y < south; y++) addresses.push([x, y]);
  const tiles = new Map(await Promise.all(addresses.map(async ([x, y]) => {
    const { data, info } = await sharp(readFileSync(fromRoot(`apps/web/public/dem/${zoom}/${x}/${y}.png`))).raw().toBuffer({ resolveWithObject: true });
    return [`${x},${y}`, (u: number, v: number) => {
      const i = (v * 256 + u) * info.channels;
      return (data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768) * TERRAIN_EXAGGERATION;
    }] as const;
  })));
  return { meta, addresses, tiles };
}

describe('terrain data', () => {
  it('interpolates the same local elevations as the terrarium tile and tapers to flat ground', async () => {
    const meta = JSON.parse(readFileSync(fromRoot('apps/web/public/dem/grid.json'), 'utf8'));
    const grid = new Uint8Array(readFileSync(fromRoot('apps/web/public/dem/grid.bin'))).buffer;
    const heightAt = sampleHeightGrid(meta, grid);
    const n = 2 ** meta.zoom;
    expect(Math.abs(heightAt(park) - heightAt(station))).toBeGreaterThan(12);
    const outer = new MercatorCoordinate((meta.x + 0.00001) / n, (meta.y + 2.1) / n).toLngLat();
    expect(heightAt([outer.lng, outer.lat])).toBeCloseTo(0, 1);
    expect(heightAt([139.2, 35.4])).toBe(0);

    for (const position of [park, station]) {
      const coordinate = MercatorCoordinate.fromLngLat(position);
      const x = coordinate.x * n, y = coordinate.y * n;
      const path = fromRoot(`apps/web/public/dem/${meta.zoom}/${Math.floor(x)}/${Math.floor(y)}.png`);
      const { data, info } = await sharp(readFileSync(path)).raw().toBuffer({ resolveWithObject: true });
      const i = (Math.floor(y % 1 * 256) * 256 + Math.floor(x % 1 * 256)) * info.channels;
      const elevation = data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
      expect(Math.abs(heightAt(position) - elevation)).toBeLessThan(1.6);
    }
  });

  it('keeps adjoining exaggerated DEM tiles continuous and the outside border level', async () => {
    const { meta: { bounds: [west, north] }, addresses, tiles } = await terrainTiles();
    let largestStep = 0, largestBorder = 0;
    for (const [x, y] of addresses) {
      const at = tiles.get(`${x},${y}`)!;
      const right = tiles.get(`${x + 1},${y}`), below = tiles.get(`${x},${y + 1}`);
      for (let i = 0; i < 256; i++) {
        if (right) largestStep = Math.max(largestStep, Math.abs(right(0, i) - at(255, i)));
        else largestBorder = Math.max(largestBorder, Math.abs(at(255, i)));
        if (below) largestStep = Math.max(largestStep, Math.abs(below(i, 0) - at(i, 255)));
        else largestBorder = Math.max(largestBorder, Math.abs(at(i, 255)));
        if (x === west) largestBorder = Math.max(largestBorder, Math.abs(at(0, i)));
        if (y === north) largestBorder = Math.max(largestBorder, Math.abs(at(i, 0)));
      }
    }
    expect(TERRAIN_EXAGGERATION).toBe(2.2);
    expect(largestBorder).toBe(0);
    expect(largestStep).toBeLessThan(7); // One source pixel is about 3.9 m at this latitude.
  });

  it('holds the viaduct level with road clearance and stops open approaches at the tunnel mouths', () => {
    const read = (path: string) => JSON.parse(readFileSync(fromRoot(path), 'utf8'));
    const rail: RailData = read('apps/web/public/data/rail.geojson');
    const grid = new Uint8Array(readFileSync(fromRoot('apps/web/public/dem/grid.bin'))).buffer;
    const heightAt = sampleHeightGrid(read('apps/web/public/dem/grid.json'), grid);
    const datum = viaductGround(rail, heightAt);
    const bridgeHeight = datum * TERRAIN_EXAGGERATION + VIADUCT_DECK_OFFSET;
    const liveWays = read('data/raw/osm/rail_20261204.json').elements as { id: number; tags?: { tunnel?: string } }[];
    const tunnelWays = new Set(liveWays.filter((element) => element.tags?.tunnel === 'yes').map(({ id }) => id));
    expect(rail.features.every(({ properties }) => !tunnelWays.has(properties.osm ?? -1))).toBe(true);
    expect(rail.features.filter(({ properties }) => properties.kind === 'bridge')).toHaveLength(2);
    expect(rail.features.filter(({ properties }) => properties.kind === 'pier').length).toBeGreaterThan(8);
    for (const { geometry, properties } of rail.features) {
      if (geometry.type !== 'LineString') continue;
      const points = geometry.coordinates as Position[];
      if (properties.kind === 'bridge') {
        expect(Math.min(...samplesAlong(points, 4).map(({ position }) => bridgeHeight - heightAt(position) * TERRAIN_EXAGGERATION))).toBeGreaterThan(3);
      }
      if (properties.kind === 'approach') {
        const portal = heightAt(points.at(-1)!);
        expect(trackElevation(0, datum, portal)).toEqual({ ground: datum, offset: VIADUCT_DECK_OFFSET });
        expect(trackElevation(1, datum, portal)).toMatchObject({ ground: portal });
        expect(trackElevation(1, datum, portal).offset).toBeCloseTo(0.18);
        expect(Math.abs(trackElevation(0.01, datum, portal).ground - datum)).toBeLessThan(0.01);
      }
    }
  });
});

describe('building shop anchors', () => {
  const data = JSON.parse(readFileSync(fromRoot('data/floors.json'), 'utf8'));
  const locations = (...ids: string[]) => ids.map((id) => ({
    id, position: JSON.parse(readFileSync(fromRoot(`data/spots/${id}.json`), 'utf8')).spot.position.value as Position,
  }));

  it('pins the six Life shops to their own fixed floor-plan locations', () => {
    const shops = locations('north-plain-farm-ryokuen', 'sotetsu-rosen-ryokuentoshi', 'anella-cafe-ryokuentoshi',
      'hac-drug-sotetsu-life', 'watts-with-ryokuentoshi', 'familymart-ryokuentoshi-higashiguchi');
    const anchors = buildingSpotAnchors(shops, data);
    expect([...anchors.values()].map(({ floor }) => floor)).toEqual([1, 1, 1, 2, 2, 1]);
    expect(new Set([...anchors.values()].map(({ position }) => position.join(','))).size).toBe(6);
    expect(anchors.get(shops[0].id)!.position[0]).toBeLessThan(anchors.get(shops[1].id)!.position[0]);
    expect(anchors.get(shops[5].id)!.position[1]).toBeLessThan(anchors.get(shops[0].id)!.position[1]);
  });

  it('keeps the post office and Piccoro above it at the same plan location and different heights', () => {
    const [post, piccoro] = locations('ryokuentoshi-ekimae-post-office', 'pikkoro-hiroba');
    const anchors = buildingSpotAnchors([post, piccoro], data);
    expect(anchors.get(post.id)!.position).toEqual(post.position);
    expect(anchors.get(piccoro.id)!.position).toEqual(post.position);
    expect(anchors.get(piccoro.id)!.height - anchors.get(post.id)!.height).toBeCloseTo(STATION_FLOOR_METRES);
  });

  it('shrinks nearby pictures without adjusting their anchor coordinates', () => {
    const shop = {x: -30, y: 45};
    const neighbours = [{x: -22, y: 45}];
    expect(fixedPinDiameter(shop, neighbours)).toBe(12);
    expect(fixedPinDiameter(shop, neighbours, 64)).toBe(64);
    expect(shop).toEqual({x: -30, y: 45});
  });
});
it('projects edited icons from the edited ground point and uses the selected height', () => {
  const spot = { id: 'edited-shop', position: [139.522, 35.439] as [number, number] };
  for (const [level, height] of [[0, 0], [2, STATION_FLOOR_METRES], [3, STATION_FLOOR_METRES * 2]] as const) {
    const anchors = buildingSpotAnchors([spot], {}, [{ id: spot.id, lon: 139.524, lat: 35.440, level }]);
    expect(anchors.get(spot.id)).toMatchObject({ position: [139.524, 35.440], ground: [139.524, 35.440], height });
    expect(spot.position).toEqual([139.522, 35.439]);
  }
});
