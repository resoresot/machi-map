import { readFileSync } from 'node:fs';
import { MercatorCoordinate } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { BUILDING_VERTEX_FLOATS, buildBuildingMesh, SCENERY_ORIGIN } from '../../apps/web/src/map/building-mesh';
import { VIADUCT_DECK_OFFSET } from '../../apps/web/src/map/rail';
import type { RailData } from '../../apps/web/src/map/rail';
import { ryokuentoshiStationFaces } from '../../apps/web/src/map/ryokuentoshi-station';

const rail: RailData = JSON.parse(readFileSync(new URL('../../apps/web/public/data/rail.geojson', import.meta.url), 'utf8'));
const origin = MercatorCoordinate.fromLngLat(SCENERY_ORIGIN);

describe('Ryokuentoshi station mesh', () => {
  it('models patches of low vegetation, wider shrubs and an open path along the parapet', () => {
    const faces = ryokuentoshiStationFaces().filter(({ topDown }) => topDown);
    const terrace = VIADUCT_DECK_OFFSET + 1.02;
    const covering = (x: number, y: number) => faces.filter(({ points }) => points.every(([ax, ay], index) => {
      const [bx, by] = points[(index + 1) % points.length];
      return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= -1e-6;
    }));
    const foliage = (x: number, y: number) => covering(x, y).filter(({ colour: [red, green, blue] }) =>
      green > red && green > blue);
    const foliageHeight = (x: number, y: number) =>
      Math.max(...foliage(x, y).flatMap(({ points }) => points.map(([, , z]) => z))) - terrace;

    // Photos show grass in front of the first large eastern shrub, multiple
    // overlapping green crowns, and red paving open along the railing.
    expect(foliageHeight(12.9, 9)).toBeGreaterThan(0);
    expect(foliageHeight(12.9, 9)).toBeLessThan(0.5);
    for (const y of [11.5, 13, 15]) expect(foliageHeight(13, y)).toBeGreaterThan(0.9);
    expect(foliageHeight(15.1, 26.7)).toBeGreaterThan(0.7);
    expect(foliageHeight(-13.3, 9.2)).toBeGreaterThan(0);
    expect(foliageHeight(-13.3, 9.2)).toBeLessThan(0.5);
    for (const [x, y] of [[16, 15], [-16.3, 9.2]]) {
      expect(foliage(x, y)).toHaveLength(0);
      expect(covering(x, y).some(({ colour: [red, green, blue], points }) =>
        red > green && green > blue && points.every(([, , z]) => Math.abs(z - terrace) < 0.05))).toBe(true);
    }
  });

  it('puts bright yellow roof surfaces on both elevated garden terraces', () => {
    const mesh = buildBuildingMesh(undefined, rail);
    const stationVertices = [];
    const start = mesh.vertices.length - mesh.stationCount * BUILDING_VERTEX_FLOATS;
    for (let i = start; i < mesh.vertices.length; i += BUILDING_VERTEX_FLOATS) {
      const [x, y, z, , , detail, , , , , , red, green, blue] = mesh.vertices.subarray(i, i + BUILDING_VERTEX_FLOATS);
      const { lng, lat } = new MercatorCoordinate(origin.x + x, origin.y + y).toLngLat();
      stationVertices.push({ lng, lat, metres: z / origin.meterInMercatorCoordinateUnits(), detail, red, green, blue });
    }
    // The two yellow roofs are independently visible in the GSI orthophoto.
    for (const [lon, lat] of [[139.5217127, 35.4394610], [139.5220524, 35.4394261]]) {
      const terrace = stationVertices.filter((v) => Math.hypot((v.lng - lon) * 90_750, (v.lat - lat) * 111_200) < 7);
      expect(terrace.some((v) => v.metres > 11 && v.detail < 0 && v.red > 0.85 && v.green > 0.51 && v.blue < 0.4)).toBe(true);
      expect(terrace.some((v) => v.metres > 8 && v.metres < 11 && v.detail < 0 && v.green > v.red && v.green > v.blue)).toBe(true);
    }
  });
});
