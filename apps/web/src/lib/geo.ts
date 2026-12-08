import type { Point } from '@machi/domain';
/** Straight-line distance in metres (haversine). */
export function distanceM(a: Point, b: Point): number {
  const R = 6371008.8, toR = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toR, dLng = (b[0] - a[0]) * toR;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toR) * Math.cos(b[1] * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export function formatDistance(m: number): string {
  if (m < 1000) return `約${Math.max(10, Math.round(m / 10) * 10)}m`;
  return `約${(m / 1000).toFixed(1)}km`;
}
export function formatWalkingDistance(m: number): { distance: string; walking: string } {
  const minutes = Math.max(1, Math.ceil(m / (4000 / 60)));
  return { distance: `直線 ${formatDistance(m)}`, walking: `目安${minutes}分〜` };
}
export function inBounds(p: Point, b: [number, number, number, number]): boolean {
  return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
}
