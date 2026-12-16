import hamburger from '../../../../assets/public/sprites/shop.food.yo.v3@256.webp?url';
import hamburgerDetail from '../../../../assets/public/sprites/shop.food.yo.v3.png?url';
import type { PublicAsset, PublicSpot, Release } from '@machi/domain';
import { seasonalAssetId, type SeasonMode } from './season';
import { withBase } from './base';
import { HIGASHITAYA_VIEWPOINT, SCENIC_FEATURE_ID } from './scenic-viewpoint';
import { shopArtFiles } from './shop-art-files';
import ordinaryBySpot from './shop-art/ordinary-by-spot.json';
import winterBounds from './shop-art/winter-bounds.json';

type SpotArtwork = PublicAsset & { layoutAssetId?: string };

const cache = new WeakMap<Release, Map<string, PublicAsset>>();
export function assetById(release: Release, id: string): PublicAsset | undefined {
  let m = cache.get(release);
  if (!m) {
    m = new Map(release.assets.map((a) => [a.id, { ...a, url: withBase(a.url), url2x: withBase(a.url2x), detailUrl: withBase(a.detailUrl), iconUrl: a.iconUrl ? withBase(a.iconUrl) : undefined }]));
    cache.set(release, m);
  }
  return m.get(id);
}

export function seasonalArtwork(release: Release, id: string, season: SeasonMode): PublicAsset | undefined {
  return assetById(release, seasonalAssetId(id, season)) ?? assetById(release, id);
}

export function categoryIconUrl(release: Release, id: string, season: SeasonMode): string | undefined {
  if (season === 'christmas' && id.startsWith('shop.') && assetById(release, id)) {
    const icon = shopArtFiles[`./shop-art/${id}.christmas@icon.webp`];
    if (icon) return icon;
  }
  // Previously published snapshots still carry the building-era category icons.
  const asset = seasonalArtwork(release, id, season) ?? seasonalArtwork(release, id.replace(/\.v4$/, '.v3'), season);
  return asset?.iconUrl ?? asset?.url;
}

// Spot filenames lack a version. Pin them to the ordinary artwork they were
// painted from, and update the binding only when the override is repainted.
const winterSources: Readonly<Record<string, string>> = ordinaryBySpot;
const normalFacades = new Set(['shop.verdure.facade-cake.v1', 'shop.duvert.roof-bread.v2', 'shop.restaurant-r.v1']);

function shopPainting(key: string, mode: SeasonMode) {
  const name = key + '.' + mode;
  const stem = './shop-art/' + name;
  const pin = shopArtFiles[stem + '@256.webp'];
  const detailUrl = shopArtFiles[stem + '.webp'];
  if (!pin || !detailUrl) return;
  const painting = { url: pin, url2x: pin, iconUrl: pin, detailUrl };
  return mode === 'christmas' && Object.hasOwn(winterBounds, name)
    ? { ...painting, layoutAssetId: 'shop-art/' + name }
    : painting;
}

function ordinaryShop(release: Release, spot: PublicSpot, asset: PublicAsset): PublicAsset {
  if (spot.id === 'gusto-ryokuentoshi' && asset.id === 'shop.food.yo.v4') {
    const id = 'shop.food.yo.v3';
    return assetById(release, id) ?? { ...asset, id, url: hamburger, url2x: hamburger, iconUrl: hamburger, detailUrl: hamburgerDetail };
  }
  if (!normalFacades.has(asset.id)) return asset;
  return { ...asset, ...shopPainting(asset.id, 'normal') };
}

export function spotMapArtwork(release: Release, spot: PublicSpot, season: SeasonMode, base = spot.mapAssetId): SpotArtwork | undefined {
  if (!base.startsWith('shop.')) {
    const asset = seasonalArtwork(release, base, season);
    if (asset?.id !== 'public.pikkoro.v1.christmas' || base !== 'public.pikkoro.v1') return asset;
    return { ...asset, ...shopPainting(base, season) };
  }
  const asset = assetById(release, base);
  if (!asset) return;
  const ordinary = ordinaryShop(release, spot, asset);
  if (season === 'normal') return ordinary;

  const override = winterSources[spot.id] === ordinary.id ? shopPainting(spot.id, season) : undefined;
  const painting = override ?? shopPainting(ordinary.id, season);
  // Keep the release ID even when the selected painting has its own geometry.
  const seasonal = assetById(release, seasonalAssetId(base, season)) ?? asset;
  return painting ? { ...seasonal, ...painting } : { ...ordinary, id: seasonal.id };
}

export function scenicSpotImage(id: string): string {
  return withBase(`/images/scenic/${id}.webp`);
}

export function spotArtwork(release: Release, spot: PublicSpot, season: SeasonMode, fromScenicFeature = false): SpotArtwork | undefined {
  const asset = spotMapArtwork(release, spot, season);
  if (spot.id === HIGASHITAYA_VIEWPOINT.spotId && !fromScenicFeature) return asset;
  const scenic = release.features.find((feature) => feature.id === SCENIC_FEATURE_ID);
  if (!asset || !scenic?.spotIds.includes(spot.id)) return asset;

  const url = scenicSpotImage(spot.id);
  return { ...asset, url, url2x: url, detailUrl: url, iconUrl: url, width: 960, height: 600 };
}
