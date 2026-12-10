import type { PublicSpot } from '@machi/domain';
/** Google Maps URL (no API key). Destination = verified entrance, else position; origin left to Google. */
export function directionsUrl(s: Pick<PublicSpot, 'entrance' | 'position'>): string {
  const p = s.entrance ?? s.position;
  const q = new URLSearchParams({ api: '1', destination: `${p[1].toFixed(6)},${p[0].toFixed(6)}`, travelmode: 'walking' });
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}
export function safeHttpUrl(u: string | null): string | null {
  if (!u) return null;
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : null; } catch { return null; }
}
export function telHref(p: string | null): string | null {
  if (!p) return null;
  const d = p.replace(/[^0-9+]/g, '');
  return /^\+?[0-9]{9,13}$/.test(d) ? `tel:${d}` : null;
}
