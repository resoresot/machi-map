import type { HousePoints } from './building-mesh';

export type MansionPoint = [lon: number, lat: number, width: number, variant: number];

// build-house-tiles drops osm for v=5. Use the same detail points before tile
// clipping, so tile boundaries and coordinate quantisation never change a roof.
export function mansionPoints(data: HousePoints): MansionPoint[] {
  const points: MansionPoint[] = [];
  const homes = data.features.filter(f => f.properties.lod === 'detail' && f.properties.v === 5)
    .sort((a, b) => a.geometry.coordinates[0] - b.geometry.coordinates[0] ||
      a.geometry.coordinates[1] - b.geometry.coordinates[1]);
  for (const { geometry, properties } of homes) {
    const [lon, lat] = geometry.coordinates;
    const nearest = [Infinity, Infinity, Infinity, Infinity];
    for (const [x, y, , variant] of points) {
      const dx = (x - lon) * 90700, dy = (y - lat) * 110540;
      nearest[variant] = Math.min(nearest[variant], dx * dx + dy * dy);
    }
    points.push([lon, lat, properties.w ?? 13, nearest.indexOf(Math.max(...nearest))]);
  }
  return points;
}
