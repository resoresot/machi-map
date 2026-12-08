import type { IconPlacement } from '@machi/domain';
import { RETAIL_BUILDINGS, ringCentre, STATION_BUILDINGS, STATION_FLOOR_METRES } from './station-buildings';
import type { Position } from './terrain';
import { floorEntry, spotFloor } from '../lib/spot-floors';

export const SEPARATE_SPOT_TOUCH_PX = 44;
export const FIXED_STREET_IDS = ['restaurant-r', 'cafe-curry-hygge', 'totaru-tei'] as const;

type Spot = { id: string; position: Position };
type ScreenPoint = { x: number; y: number };
type BuildingAnchor = { position: Position; ground: Position; height: number; building: string; floor: number };

export const spotPositionKey = ({ position: [lon, lat] }: Spot) => `${lon.toFixed(5)},${lat.toFixed(5)}`;
const buildingKey = (name: string) => name.normalize('NFKC').toUpperCase().replace(/[\s.・]/g, '').replace(/BUILDING$/, '');

/** Floor-plan positions affect the illustration. Directions still use the original spot data. */
export function buildingSpotAnchors(spots: readonly Spot[], data: unknown, overrides: readonly IconPlacement[] = []) {
  const buildings = new Map([...STATION_BUILDINGS, ...RETAIL_BUILDINGS]
    .map((building) => [buildingKey(building.name), building]));
  const anchors = new Map<string, BuildingAnchor>();
  const edited = new Map(overrides.map((placement) => [placement.id, placement]));
  for (const spot of spots) {
    const entry = floorEntry(data, spot.id);
    const override = edited.get(spot.id);
    if (override) {
      const position: Position = [override.lon, override.lat];
      const floor = override.level || 1;
      anchors.set(spot.id, { position, ground: position, floor, height: (floor - 1) * STATION_FLOOR_METRES,
        building: typeof entry?.building === 'string' ? entry.building : '' });
      continue;
    }
    if (typeof entry?.building !== 'string') continue;
    const floor = spotFloor(data, spot.id);
    const building = buildings.get(buildingKey(entry.building));
    if (!floor || (building && floor > building.floors)) continue;
    const point = entry.displayAnchor?.position;
    const position: Position = Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)
      ? [point[0], point[1]]
      : spot.position;
    const part = building?.parts.find(({ front }) => front !== null) ?? building?.parts[0];
    anchors.set(spot.id, { position, ground: part ? ringCentre(part.ring) : position,
      height: 1.65 + (floor - 1) * STATION_FLOOR_METRES, building: entry.building, floor });
  }
  return anchors;
}

export function fixedPinDiameter(point: ScreenPoint, neighbours: readonly ScreenPoint[], standardSize?: number) {
  if (standardSize !== undefined) return standardSize;
  const gap = Math.min(...neighbours.map(({ x, y }) => Math.hypot(x - point.x, y - point.y)));
  return Math.max(12, Math.min(42, gap * 0.8));
}
