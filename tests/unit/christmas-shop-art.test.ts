import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { seasonalAssetId } from '../../apps/web/src/lib/season';
import { HIGASHITAYA_VIEWPOINT } from '../../apps/web/src/lib/scenic-viewpoint';
import { spriteBounds } from '../../apps/web/src/map/bubbles';
import winterSpots from '../../assets/source/winter-spots.json';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

describe('Christmas illustrations', () => {
  it('keeps scenic map pins consistent with the feature and uses seasonal variants for the other spots', () => {
    const root = 'apps/web/public/';
    const current = read(root + 'releases/current.json');
    const release = read(root + current.snapshotPath);
    const scenic = new Set(read('data/features/scenic-spots.json').spotIds);
    for (const { id, mapAssetId } of release.spots) {
      expect(seasonalAssetId(mapAssetId, 'normal')).toBe(mapAssetId);
      const winter = seasonalAssetId(mapAssetId, 'christmas');
      if (scenic.has(id) && id !== HIGASHITAYA_VIEWPOINT.spotId) {
        expect(mapAssetId).toBe(`scenic.${id}.v1`);
        expect(winter).toBe(mapAssetId);
      } else {
        expect(winter, mapAssetId).not.toBe(mapAssetId);
      }
      expect(release.assets.find((asset: { id: string }) => asset.id === winter)?.url2x, winter).toBeTruthy();
    }
    expect(release.assets.some((asset: { id: string }) => asset.id === HIGASHITAYA_VIEWPOINT.assetId)).toBe(true);
  });

  it('keeps the painted footprint of seasonal spot artwork close to its ordinary size', () => {
    for (const id of winterSpots) {
      const area = (assetId: string) => {
        const { w, h } = spriteBounds({ id, category: id.startsWith('park.') ? 'park' : 'food', assetId, x: 0, y: 0 }, 48);
        return w * h;
      };
      const ratio = Math.sqrt(area(seasonalAssetId(id, 'christmas')) / area(id));
      expect(ratio, id).toBeGreaterThanOrEqual(0.90);
      if (id.startsWith('park.')) expect(ratio, id).toBeLessThanOrEqual(1.1);
    }
  });

  it('publishes distinct illustrations for the two kominka restaurants and BOSCO', () => {
    const root = 'apps/web/public/';
    const release = read(root + read(root + 'releases/current.json').snapshotPath);
    for (const [id, assetId] of [
      ['kyuemontei', 'shop.kyuemontei.kominka-french.v1'],
      ['inohanatei', 'shop.inohanatei.kominka-washoku.v1'],
      ['torattoria-bosco', 'shop.bosco.pasta.v1'],
    ]) {
      expect(release.spots.find((spot: { id: string }) => spot.id === id)?.mapAssetId).toBe(assetId);
    }
  });

  it('keeps excluded stores from being republished by a data import', () => {
    const assignment = read('data/assign.json');
    for (const id of ['hac-drug-sotetsu-life', 'hac-drug-ryokuentoshi', 'sotetsu-rosen-ryokuentoshi', 'ryokuentoshi-ekimae-post-office']) {
      expect(assignment.withdrawn[id]).toBeTruthy();
      expect(read(`data/spots/${id}.json`).spot.publishState).toBe('withdrawn');
    }
  });
});
