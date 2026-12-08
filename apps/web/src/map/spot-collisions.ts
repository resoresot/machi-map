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
