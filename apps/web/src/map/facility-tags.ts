import nurseryYards from '../../../../packages/map-style/nursery-yards.json';
import type { CampusFootprints } from './building-mesh';
import type { Position } from './terrain';

type Facility = { title: string; subtitle: string; rings: number[][][]; center: Position; hitRadiusM: number };
export type FacilityTag = Pick<Facility, 'title' | 'subtitle'> & { position: Position };

const METRES_PER_LON = 90700;
const METRES_PER_LAT = 110540;

const nurseryNames: Record<string, string> = {
  'kashiwa-nursery': '柏保育園',
  'ryokuen-naeba-nursery': '緑園なえば保育園',
  'yokohama-rumbiny-nursery': '横浜ルンビニー保育園',
};

function ringCenter(ring: number[][]): Position {
  let sx = 0, sy = 0;
  for (const [x, y] of ring) { sx += x; sy += y; }
  return [sx / ring.length, sy / ring.length];
}

function distM(a: Position, b: Position): number {
  return Math.hypot((a[0] - b[0]) * METRES_PER_LON, (a[1] - b[1]) * METRES_PER_LAT);
}

export function facilityFootprints(campuses?: CampusFootprints): Facility[] {
  const buildings = (campuses?.features ?? []).flatMap(({ properties, geometry }) => {
    const rings = geometry.coordinates;
    const center = ringCenter(rings[0]);
    switch (properties.campus) {
      case 'ferris': return [{ title: 'フェリス女学院大学', subtitle: '緑園キャンパス', rings, center, hitRadiusM: 42 }];
      case 'ryokuen-gakuen': return [{ title: '横浜市立緑園学園', subtitle: '義務教育学校', rings, center, hitRadiusM: 42 }];
      case 'nursery': return [{ title: properties.name, subtitle: '保育園', rings, center, hitRadiusM: 22 }];
      default: return [];
    }
  });
  const yards = nurseryYards.map(({ id, yard }) => ({
    title: nurseryNames[id], subtitle: '保育園', rings: [yard], center: ringCenter(yard), hitRadiusM: 18,
  }));
  return [...buildings, ...yards];
}

function contains([lng, lat]: Position, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i], [prevX, prevY] = ring[j];
    if ((y > lat) !== (prevY > lat) && lng < x + (prevX - x) * (lat - y) / (prevY - y)) inside = !inside;
  }
  return inside;
}

export function facilityAt(facilities: Facility[], position: Position): FacilityTag | null {
  const exact = facilities.find(({ rings: [outer, ...holes] }) =>
    outer && contains(position, outer) && !holes.some((hole) => contains(position, hole)));
  if (exact) return { title: exact.title, subtitle: exact.subtitle, position };
  // Relaxed hit area matching the illustrated sprite extent so smaller nurseries (e.g. あかちゃんのいえ) tap reliably.
  let best: Facility | null = null;
  let bestDist = Infinity;
  for (const f of facilities) {
    const d = distM(position, f.center);
    if (d <= f.hitRadiusM && d < bestDist) {
      best = f;
      bestDist = d;
    }
  }
  return best ? { title: best.title, subtitle: best.subtitle, position } : null;
}

// The tag's bottom edge sits 6 px above its anchor. Reserve room for two lines and the close button.
export function facilityTagY(bottom: number, pictureHeight: number, viewportHeight: number) {
  const top = bottom - pictureHeight;
  if (top >= 68) return top;
  return Math.min(viewportHeight, bottom + 68);
}

type ScreenPoint = { x: number; y: number };

export function facilityTagPoint(
  tap: ScreenPoint,
  { width, height }: { width: number; height: number },
  picture: ScreenPoint & { height: number },
): ScreenPoint {
  const inViewport = ({ x, y }: ScreenPoint) => x >= 0 && y >= 0 && x <= width && y <= height;
  if (!inViewport(tap)) return { x: -300, y: -100 };

  const margin = Math.min(128, width / 2);
  return {
    x: Math.max(margin, Math.min(width - margin, tap.x)),
    y: inViewport(picture)
      ? facilityTagY(picture.y, picture.height, height)
      : Math.min(height, Math.max(68, tap.y)),
  };
}
