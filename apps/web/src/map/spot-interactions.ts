import type { Map } from 'maplibre-gl';
import type { FacilityTag } from './facility-tags';
import type { SpotArtwork } from './spot-collisions';

type SpotSelection = {
  onSelect: (id: string | null, opts?: { direct?: boolean }) => void;
  onSelectMany?: (ids: string[]) => void;
  artwork: SpotArtwork[];
  hidden?: ReadonlySet<string>;
  findFacility?: (x: number, y: number) => FacilityTag | null;
  onFacility?: (facility: FacilityTag | null) => void;
};

function distanceFromArtwork(bounds: SpotArtwork, x: number, y: number) {
  const dx = Math.max(bounds.x - x, x - bounds.x - bounds.w, 0);
  const dy = Math.max(bounds.y - y, y - bounds.y - bounds.h, 0);
  return Math.hypot(dx, dy);
}

export function bindSpotInteractions(map: Map, selection: () => SpotSelection) {
  const pick = (x: number, y: number, pinId?: string) => {
    const { onSelect, onSelectMany, artwork, hidden, findFacility, onFacility } = selection();
    const displayed = artwork.filter(({ id }) => !hidden?.has(id));
    const pin = displayed.find(({ id }) => id === pinId);
    // Sprite canvases have transparent edges. Match the bounds of the painted artwork.
    const exact = displayed.filter((bounds) => distanceFromArtwork(bounds, x, y) === 0);
    // A 44px button can extend over a neighbour. A painted hit wins over its transparent margin.
    const primary = pin && exact.includes(pin) ? pin : exact.at(-1) ?? pin;
    const buildings = new Set([...exact, ...(pin ? [pin] : [])].map(({ building }) => building).filter(Boolean));
    const candidates = artwork.filter((bounds) => exact.includes(bounds) ||
      (hidden?.has(bounds.id) && (
        (exact.length > 0 && distanceFromArtwork(bounds, x, y) === 0) ||
        (bounds.building && buildings.has(bounds.building))
      )));
    if (pin && !exact.includes(pin) && candidates.some(({ id }) => hidden?.has(id))) candidates.push(pin);
    if (primary && candidates.length > 1 && onSelectMany) {
      onFacility?.(null);
      onSelectMany([...new Set([primary.id, ...candidates.map(({ id }) => id)])]);
      return;
    }
    if (primary) {
      onFacility?.(null);
      onSelect(primary.id, pinId ? { direct: true } : undefined);
      return;
    }
    if (pinId && !hidden?.has(pinId)) {
      onFacility?.(null);
      onSelect(pinId, { direct: true });
      return;
    }
    const facility = findFacility?.(x, y) ?? null;
    onFacility?.(facility);
    if (facility) {
      onSelect(null);
      return;
    }
    const nearest = displayed.map((bounds) => ({ id: bounds.id, distance: distanceFromArtwork(bounds, x, y) }))
      .filter(({ distance }) => distance <= 18).sort((a, b) => a.distance - b.distance);
    onSelect(nearest[0]?.id ?? null);
  };
  map.on('click', ({ point: { x, y } }) => pick(x, y));
  map.on('mousemove', ({ point: { x, y } }) => {
    if (map.isMoving()) return;
    const { artwork, hidden, findFacility } = selection();
    const overSpot = artwork.some((bounds) => !hidden?.has(bounds.id) && distanceFromArtwork(bounds, x, y) === 0);
    const cursor = overSpot || findFacility?.(x, y) ? 'pointer' : '';
    if (map.getCanvas().style.cursor !== cursor) map.getCanvas().style.cursor = cursor;
  });
  map.on('mouseout', () => { map.getCanvas().style.cursor = ''; });
  return pick;
}
