import winterSpots from '../../../../assets/source/winter-spots.json';

export type SeasonMode = 'normal' | 'christmas';

const KEY = 'ryokuen:season:v1';

function defaultSeason(): SeasonMode {
  return new Date().getMonth() === 11 ? 'christmas' : 'normal';
}

export function loadSeason(): SeasonMode {
  const param = new URLSearchParams(location.search).get('season');
  if (param === 'normal' || param === 'christmas') return param;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'normal' || saved === 'christmas') return saved;
  } catch { /* ignore storage errors */ }
  return defaultSeason();
}

export function saveSeason(mode: SeasonMode): void {
  try { localStorage.setItem(KEY, mode); } catch { /* ignore storage errors */ }
}

export const XMAS_ASSET_MAP: Record<string, string> = {
  'landmark.station.v1': 'landmark.station.xmas.v1',
  'shop.cake.v3': 'shop.cake.xmas.v1',
  'shop.bakery.v3': 'shop.bakery.xmas.v1',
  'shop.cafe.v3': 'shop.cafe.xmas.v1',
  ...Object.fromEntries(winterSpots.map((id) => [id, `${id}.christmas`])),
};

export function seasonalAssetId(id: string, season: SeasonMode): string {
  return season === 'christmas' ? (XMAS_ASSET_MAP[id] ?? id) : id;
}
