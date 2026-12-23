import { PARKING_CARS } from './parking-cars';
import type { SeasonMode } from '../lib/season';
import type { Map as MapLibreMap, SymbolLayerSpecification } from 'maplibre-gl';
import { detachedHouseFilter, HOUSE_ICON_OPACITY, HOUSE_ICON_SIZE, houseIcon, PAINTED_BUILDINGS, ROADSIDE_BUILDINGS, seasonalBuildingId } from './houses';
import type { Position } from './terrain';

const watercolors = import.meta.glob<string>('./watercolor/*.webp', { eager: true, query: '?url', import: 'default' });
const numberedIds = {
  normal: PAINTED_BUILDINGS,
  christmas: [...PAINTED_BUILDINGS, ...ROADSIDE_BUILDINGS].map(id => seasonalBuildingId(id, 'christmas')),
};
const artwork = new Map(Object.entries(numberedIds).flatMap(([season, ids]) => ids.map((id, index) => {
  const number = String(index + 1).padStart(2, '0');
  const suffix = season === 'christmas' ? '-winter' : '';
  return [id, watercolors[`./watercolor/${number}${suffix}.webp`]] as const;
})));

// The station facades share the same painted artwork in both seasons.
const stationArt = {
  'building.amnis.v1': new URL('./watercolor/amnis.svg', import.meta.url).href,
  'building.loggia.v1': new URL('./watercolor/loggia.svg', import.meta.url).href,
};
for (const [id, url] of Object.entries(stationArt)) artwork.set(id, url);
// Shared across seasons, queued with the schools. A failed nursery must not block winter houses.
artwork.set('deco.playground.naeba-bridge.v1', new URL('./watercolor/naeba-bridge.svg', import.meta.url).href);
artwork.set('deco.nursery.naeba.v1', new URL('./watercolor/naeba.svg', import.meta.url).href);
artwork.set('deco.nursery.kashiwa.v1', new URL('./watercolor/kashiwa.svg', import.meta.url).href);
const stationIds = Object.keys(stationArt);
const assetIds = {
  normal: [...numberedIds.normal, ...stationIds],
  christmas: [...numberedIds.christmas, ...stationIds],
};

export function watercolorAssetIds(season: SeasonMode): readonly string[] {
  return assetIds[season];
}

export function isWatercolorAsset(id: string): boolean {
  return artwork.has(id);
}

export function watercolorUrl(id: string): string | undefined {
  return artwork.get(id);
}

export function spriteAssetId(id: string): string {
  return id.replace(/:(small|overview|medium|128)$/, '');
}

export function displayedWatercolorSeason(
  hasImage: (id: string) => boolean,
  requested: SeasonMode,
  displayed: SeasonMode | undefined,
): SeasonMode {
  if (!displayed || requested === displayed) return requested;
  if (assetIds[requested].every(hasImage) || !assetIds[displayed].every(hasImage)) return requested;
  return displayed;
}

export function addResidentialHouseLayer(
  map: MapLibreMap,
  anchors: readonly Position[],
  season: SeasonMode,
  layout: NonNullable<SymbolLayerSpecification['layout']>,
  tileRoot: string,
  enqueue: (id: string) => void,
  mansionAnchors: readonly Position[] = [],
): void {
  map.addSource('houses', {
    type: 'vector',
    url: tileRoot + '/tiles.json',
    tiles: [tileRoot + '/{z}/{x}/{y}.pbf'],
  });
  map.addLayer({
    id: 'house-symbols', type: 'symbol', source: 'houses', 'source-layer': 'houses',
    filter: detachedHouseFilter(anchors, mansionAnchors,
      PARKING_CARS.features.map(({ geometry: { coordinates: [lon, lat] } }) => [lon, lat])),
    layout: { ...layout, 'icon-image': houseIcon(map, season), 'icon-size': HOUSE_ICON_SIZE },
    paint: { 'icon-opacity': HOUSE_ICON_OPACITY },
  });
  watercolorAssetIds(season).forEach(enqueue);
}

export async function loadWatercolorImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.fetchPriority = 'low';
  image.src = url;
  await image.decode();
  return image;
}
