import type { FeatureCollection, LineString, Point, Polygon } from 'geojson';
import { METRES_PER_LAT, METRES_PER_LON, pointAlong } from './station-buildings';
import type { GroundHeight, Position } from './terrain';
import { SHIKI_RAIL_PORTAL } from './shiki-corridor';

export type RailData = FeatureCollection<LineString | Point | Polygon, { kind: 'bridge' | 'approach' | 'surface' | 'pier' | 'station' | 'platform'; osm?: number }>;
export const VIADUCT_MIN_ZOOM = 14.2;
export const VIADUCT_DECK_OFFSET = 7.2;
export const STATION_HEIGHT = 5.5;
// The train illustration sits at the south platform end, clear of the gardens and outlooks.
export const STATION_ICON_POSITION: Position = [139.521786, 35.4392101];

export const distanceM = (a: Position, b: Position) =>
  Math.hypot((b[0] - a[0]) * METRES_PER_LON, (b[1] - a[1]) * METRES_PER_LAT);

export function shikiTrackGround(heightAt: GroundHeight) {
  // The coarse landmark grid smooths the cutting into the higher ground at its
  // sides. Set the two open tracks and the portal on a common, lower datum.
  return heightAt(SHIKI_RAIL_PORTAL.coordinate) - 0.12;
}

export function samplesAlong(line: Position[], interval: number) {
  const spans = line.slice(1).map((end, i) => ({ start: line[i], end, length: distanceM(line[i], end) }))
    .filter(({ length }) => length > 0);
  if (!spans.length) return [];
  const total = spans.reduce((sum, span) => sum + span.length, 0);
  const steps = Math.ceil(total / interval);
  let index = 0, passed = 0;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const distance = total * t;
    while (index + 1 < spans.length && distance > passed + spans[index].length) {
      passed += spans[index++].length;
    }
    const { start, end, length } = spans[index];
    return { position: pointAlong(start, end, (distance - passed) / length), t };
  });
}

export function viaductGround(rail: RailData, heightAt: GroundHeight) {
  const levels = rail.features.flatMap(({ geometry, properties }) => {
    if (properties.kind !== 'bridge' || geometry.type !== 'LineString') return [];
    const coords = geometry.coordinates as Position[];
    return samplesAlong(coords, 4).map(({ position }) => heightAt(position));
  });
  // Use the highest smoothed grade along the OSM span. A fixed deck offset keeps
  // the underside clear even at the abutments, with no dips over road crossings.
  return levels.length ? Math.max(...levels) - 1.2 : 0;
}

/** One level over the bridge, with zero grade at its joins and each tunnel mouth. */
export function trackElevation(t: number, bridgeDatum: number, portalDatum: number) {
  const blend = t * t * (3 - 2 * t);
  return { ground: bridgeDatum + (portalDatum - bridgeDatum) * blend, offset: VIADUCT_DECK_OFFSET * (1 - blend) + 0.18 * blend };
}
