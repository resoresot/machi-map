import { SEPARATE_SPOT_TOUCH_PX } from './spot-anchors';
import type { spriteBounds } from './bubbles';

export type SpotArtwork = ReturnType<typeof spriteBounds> & { building?: string };

function overlapArea(a: SpotArtwork, b: SpotArtwork) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return w * h;
}

/** The last DOM sibling paints in front. A hidden sprite cannot cover another sprite. */
export function hiddenSpotIds(paintOrder: readonly SpotArtwork[], selectedId: string | null) {
  const hidden = new Set<string>();
  const foreground: SpotArtwork[] = [];
  for (let i = paintOrder.length - 1; i >= 0; i--) {
    const rear = paintOrder[i];
    const area = rear.w * rear.h;
    if (rear.id !== selectedId && area > 0 && foreground.some((front) => overlapArea(front, rear) * 3 >= area)) {
      hidden.add(rear.id);
    } else {
      foreground.push(rear);
    }
  }
  return hidden;
}

export function spotPriority(id: string) {
  return Number(id === 'ryokuentoshi-station' || id === 'anella-cafe-ryokuentoshi');
}

export function nearbyTitle(categories: string[]) {
  return categories.some(category => ['station', 'park', 'walk', 'public'].includes(category))
    ? 'この場所のスポット' : 'この場所のお店';
}

export function sunStageScale(_zoom: number) {
  return 1;
}

export const REN_IDS = ['ren-omocha-bunko', 'ren-kongari-kobo'];

// Move the two pictures equally along their projected axis. Never change geographic anchors.
export function renOffsets(frame: readonly SpotArtwork[]) {
  const offsets = new Map<string, { x: number; y: number }>();
  const [a, b] = REN_IDS.map(id => frame.find(item => item.id === id));
  if (!a || !b) return offsets;
  const dx = b.x + b.w / 2 - a.x - a.w / 2;
  const dy = b.y + b.h / 2 - a.y - a.h / 2;
  const length = Math.hypot(dx, dy);
  const ux = length ? dx / length : 0, uy = length ? dy / length : 1;
  const gap = (first: number, second: number) =>
    (Math.max(SEPARATE_SPOT_TOUCH_PX, first) + Math.max(SEPARATE_SPOT_TOUCH_PX, second)) / 2;
  const required = Math.min(
    ux ? gap(a.w, b.w) / Math.abs(ux) : Infinity,
    uy ? gap(a.h, b.h) / Math.abs(uy) : Infinity,
  );
  if (length >= required) return offsets;
  const delta = (required - length) / 2;
  offsets.set(a.id, { x: -ux * delta, y: -uy * delta });
  offsets.set(b.id, { x: ux * delta, y: uy * delta });
  return offsets;
}
