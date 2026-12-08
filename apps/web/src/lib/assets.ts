import type { PublicAsset, Release } from '@machi/domain';
import { seasonalAssetId, type SeasonMode } from './season';
import { withBase } from './base';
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
