import type { PublicAsset, PublicSpot, Release } from '@machi/domain';
import { seasonalAssetId, type SeasonMode } from './season';
import { withBase } from './base';
import { HIGASHITAYA_VIEWPOINT, SCENIC_FEATURE_ID } from './scenic-viewpoint';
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

export function scenicSpotImage(id: string): string {
  return withBase(`/images/scenic/${id}.webp`);
}

export function spotArtwork(release: Release, spot: PublicSpot, season: SeasonMode, fromScenicFeature = false): PublicAsset | undefined {
  const asset = seasonalArtwork(release, spot.mapAssetId, season);
  if (spot.id === HIGASHITAYA_VIEWPOINT.spotId && !fromScenicFeature) return asset;
  const scenic = release.features.find((feature) => feature.id === SCENIC_FEATURE_ID);
  if (!asset || !scenic?.spotIds.includes(spot.id)) return asset;

  const url = scenicSpotImage(spot.id);
  return { ...asset, url, url2x: url, detailUrl: url, iconUrl: url, width: 960, height: 600 };
}
