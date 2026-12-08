import data from '../../../../packages/map-style/station-buildings.json';
import type { Position } from './terrain';

type Part = { ring: Position[]; front: number | null };
export type StationBuilding = { name: string; osmId: number; floors: number; parts: Part[]; kind?: 'retail' };

const stationArea = data as StationBuilding[];
export const STATION_BUILDINGS = stationArea.filter((building) => building.kind !== 'retail');
export const RETAIL_BUILDINGS = stationArea.filter((building) => building.kind === 'retail');
export const STATION_FLOOR_METRES = 3.55;

type RoofPart = [west: number, south: number, east: number, north: number, levels: number,
  roof?: 'barrel' | 'glass' | 'lean-to'];
type StationRoof = { base: number; angle?: number; upper: RoofPart[]; annex?: RoofPart[] };

// Fractions of each building's surveyed envelope, west to east and south to north.
// The multi-level plans identify the open passages between the upper volumes:
// https://www.sawadalab.se.shibaura-it.ac.jp/kyouzai/妨害フォルダ/基礎知識/街/green.pdf
// Exterior and overhead photographs show which volumes carry vaulted or glazed roofs:
// https://mirutake.sakura.ne.jp/Gekisya/index00ss.html
export const STATION_ROOFS: Record<string, StationRoof> = {
  XYSTUS: {
    base: 3, angle: 14,
    upper: [
      [0.06, 0.56, 0.24, 0.96, 5, 'barrel'], [0.28, 0.57, 0.46, 0.96, 5, 'barrel'],
      [0.50, 0.56, 0.69, 0.96, 5, 'barrel'], [0.73, 0.55, 0.94, 0.96, 5, 'barrel'],
      [0.60, 0.02, 0.75, 0.41, 5, 'barrel'], [0.81, 0.02, 0.98, 0.41, 5, 'barrel'],
      [0.10, 0.05, 0.53, 0.43, 4, 'glass'],
    ],
    annex: [[0.05, 0.02, 0.96, 0.29, 5, 'barrel'], [0.06, 0.37, 0.97, 0.61, 4, 'barrel'],
      [0.07, 0.70, 0.97, 0.98, 4, 'barrel']],
  },
  PRADO: { base: 3, upper: [[0.02, 0.13, 0.37, 0.73, 4], [0.39, 0.23, 0.92, 0.72, 4, 'glass'],
    [0.91, 0.07, 0.99, 0.65, 4]] },
  AMNIS: { base: 3, upper: [[0.02, 0.35, 0.24, 0.79, 4], [0.25, 0.35, 0.92, 0.76, 4, 'glass'],
    [0.49, 0.01, 0.87, 0.33, 4], [0.79, 0.77, 0.99, 0.98, 4]] },
  ARCUS: { base: 2, upper: [[0.01, 0.50, 0.99, 0.97, 3], [0.02, 0.20, 0.90, 0.49, 3, 'glass'],
    [0.51, 0.02, 0.71, 0.33, 4.15], [0.02, 0.01, 0.36, 0.27, 2.35]] },
  OBERISK: { base: 3, angle: 13, upper: [[0.02, 0.12, 0.30, 0.86, 4], [0.31, 0.49, 0.61, 0.89, 4, 'glass'],
    [0.62, 0.10, 0.96, 0.89, 4]] },
  LOGGIA: { base: 3, angle: 11, upper: [[0.08, 0.08, 0.94, 0.33, 4], [0.54, 0.31, 0.94, 0.66, 4],
    [0.04, 0.34, 0.49, 0.77, 4, 'glass'], [0.06, 0.72, 0.46, 0.96, 4]] },
  'G・F': { base: 3, upper: [[0.34, 0.07, 0.86, 0.68, 6], [0.35, 0.55, 0.78, 0.99, 4, 'lean-to'],
    [0.08, 0.06, 0.47, 0.51, 4]] },
};

export const METRES_PER_LON = 111320 * Math.cos(35.44 * Math.PI / 180);
export const METRES_PER_LAT = 110540;

export function ringCentre(ring: Position[]): Position {
  return ring.reduce<Position>(([x, y], [a, b]) => [x + a / ring.length, y + b / ring.length], [0, 0]);
}

export function pointAlong(a: Position, b: Position, t: number): Position {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function streetFacade(building: StationBuilding, front?: number) {
  const part = building.parts.find((item) => item.front !== null)!;
  const edge = front ?? part.front!;
  const centre = ringCentre(part.ring);
  const area = part.ring.reduce((sum, [x, y], i) => {
    const [u, v] = part.ring[(i + 1) % part.ring.length];
    return sum + (x - centre[0]) * (v - centre[1]) - (u - centre[0]) * (y - centre[1]);
  }, 0);
  return { centre, start: part.ring[edge], end: part.ring[(edge + 1) % part.ring.length], outside: -Math.sign(area) };
}
