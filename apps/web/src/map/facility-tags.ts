import nurseryYards from '../../../../packages/map-style/nursery-yards.json';
import type { CampusFootprints } from './building-mesh';
import type { Position } from './terrain';

type Facility = { title: string; subtitle: string; rings: number[][][] };
export type FacilityTag = Pick<Facility, 'title' | 'subtitle'> & { position: Position };

const nurseryNames: Record<string, string> = {
  'kashiwa-nursery': '柏保育園',
  'ryokuen-naeba-nursery': '緑園なえば保育園',
  'yokohama-rumbiny-nursery': '横浜ルンビニー保育園',
};

export function facilityFootprints(campuses?: CampusFootprints): Facility[] {
  const buildings = (campuses?.features ?? []).flatMap(({ properties, geometry }) => {
    const rings = geometry.coordinates;
    switch (properties.campus) {
      case 'ferris': return [{ title: 'フェリス女学院大学', subtitle: '緑園キャンパス', rings }];
      case 'ryokuen-gakuen': return [{ title: '横浜市立緑園学園', subtitle: '義務教育学校', rings }];
      case 'nursery': return [{ title: properties.name, subtitle: '保育園', rings }];
      default: return [];
    }
  });
  const yards = nurseryYards.map(({ id, yard }) => ({ title: nurseryNames[id], subtitle: '保育園', rings: [yard] }));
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
  const facility = facilities.find(({ rings: [outer, ...holes] }) =>
    outer && contains(position, outer) && !holes.some((hole) => contains(position, hole)));
  return facility ? { title: facility.title, subtitle: facility.subtitle, position } : null;
}
