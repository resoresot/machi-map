import type * as maplibregl from 'maplibre-gl';
import { withBase } from '../lib/base';

const TEXTURE_FILES = [
  ['paper-ground', '/textures/paper-ground.png'],
  ['wc-school', '/textures/wc-school.png'],
  ['wc-park', '/textures/wc-park.png'],
  ['wc-wood', '/textures/wc-wood.png'],
  ['wc-grass', '/textures/wc-grass.png'],
  ['wc-pitch', '/textures/wc-pitch.png'],
  ['wc-water', '/textures/wc-water.png'],
  ['wc-road', '/textures/wc-road.png'],
] as const;

const FILL_PATTERNS: readonly [layerId: string, imageId: string][] = [
  ['residential', 'paper-ground'],
  ['school', 'wc-school'],
  ['grass', 'wc-grass'],
  ['wood', 'wc-wood'],
  ['park', 'wc-park'],
  ['pitch', 'wc-pitch'],
  ['water', 'wc-water'],
  ['road-area', 'wc-road'],
];

/** Load seamless hand-drawn watercolor/paper textures and apply them to base map layers. */
export async function applyHanddrawnMapTextures(
  map: maplibregl.Map,
  isCurrent: () => boolean,
): Promise<void> {
  await Promise.all(
    TEXTURE_FILES.map(async ([id, path]) => {
      if (map.hasImage(id)) return;
      try {
        const res = await map.loadImage(withBase(path));
        if (!isCurrent() || map.hasImage(id)) return;
        map.addImage(id, res.data, { pixelRatio: 2 });
      } catch {
        // Keep solid fallback colors if a texture fails to load.
      }
    }),
  );
  if (!isCurrent()) return;
  if (map.getLayer('ground') && map.hasImage('paper-ground')) {
    map.setPaintProperty('ground', 'background-pattern', 'paper-ground');
  }
  for (const [layerId, imageId] of FILL_PATTERNS) {
    if (map.getLayer(layerId) && map.hasImage(imageId)) {
      map.setPaintProperty(layerId, 'fill-pattern', imageId);
    }
  }
}
