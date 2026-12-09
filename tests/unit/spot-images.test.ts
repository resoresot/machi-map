import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSpotImages } from '../../apps/web/src/map/spot-images';

afterEach(() => vi.useRealTimers());

const whiteMatteSpots = ['public.pikkoro.v1', 'shop.food.teishoku.v1', 'shop.food.bento.v1'];

it.each(whiteMatteSpots)('publishes both seasons of %s without a rectangular matte', async (id) => {
  const { assets } = JSON.parse(readFileSync('assets/rights/manifest.json', 'utf8'));
  for (const edition of [id, `${id}.christmas`]) {
    const asset = assets.find((candidate: { id: string }) => candidate.id === edition);
    expect(asset, edition).toBeDefined();
    for (const url of [asset.url, asset.url2x, asset.detailUrl, asset.iconUrl]) {
      const { data, info } = await sharp(`apps/web/public${url}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let left = info.width;
      let right = -1;
      let top = info.height;
      let bottom = -1;
      let painted = 0;
      for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
          if (data[(y * info.width + x) * 4 + 3] < 240) continue;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
          painted++;
        }
      }
      expect(painted, url).toBeGreaterThan(0);
      expect(painted / ((right - left + 1) * (bottom - top + 1)), url).toBeLessThan(0.92);
    }
  }
});

describe('map artwork loading', () => {
  it('retries a dropped shop image with backoff before starting scenery and refreshes after registration', async () => {
    vi.useFakeTimers();
    const loaded = new Set<string>();
    const attempts: string[] = [];
    const refresh = vi.fn();
    let dropped = false;
    const images = loadSpotImages(['cake', 'cafe'], ['tree'], async (id) => {
      attempts.push(id);
      if (id === 'cake' && !dropped) { dropped = true; throw new Error('dropped'); }
      loaded.add(id);
    }, (id) => loaded.has(id), refresh);
    await vi.advanceTimersByTimeAsync(0);
    expect(attempts).toEqual(['cake', 'cafe']);
    images.missing('cake');
    await vi.advanceTimersByTimeAsync(239);
    expect(attempts.filter((id) => id === 'cake')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(attempts).toEqual(['cake', 'cafe', 'cake', 'tree']);
    expect(refresh).toHaveBeenCalledWith('cake');
    images.dispose();
  });

  it('loads an image again on styleimagemissing and ignores duplicates and unknown ids', async () => {
    const loaded = new Set<string>();
    const load = vi.fn(async (id: string) => { loaded.add(id); });
    const refresh = vi.fn();
    const images = loadSpotImages(['shop'], [], load, (id) => loaded.has(id), refresh);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    loaded.delete('shop');
    images.missing('shop');
    images.missing('shop');
    images.missing('unknown');
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(load.mock.calls).toEqual([['shop'], ['shop']]);
    images.dispose();
  });

  it('fetches out-of-view or inactive artwork only when it is requested', async () => {
    const loaded = new Set<string>();
    const load = vi.fn(async (id: string) => { loaded.add(id); });
    const images = loadSpotImages(['shop'], ['tree'], load, (id) => loaded.has(id), () => {}, ['seasonal']);
    await vi.waitFor(() => expect(load.mock.calls).toEqual([['shop'], ['tree']]));
    images.missing('seasonal');
    images.missing('seasonal');
    await vi.waitFor(() => expect(load.mock.calls).toEqual([['shop'], ['tree'], ['seasonal']]));
    images.dispose();
  });

  it('lets visible spot art move ahead of requests already queued', async () => {
    const started: string[] = [];
    const finish: Array<() => void> = [];
    const images = loadSpotImages(['a', 'b', 'c', 'd', 'e', 'f', 'far'], ['tree'], (id) => {
      started.push(id);
      return new Promise<void>((resolve) => finish.push(resolve));
    }, () => false, () => {}, ['near']);
    images.missing('near', true);
    expect(started).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    finish[0]();
    await vi.waitFor(() => expect(started[6]).toBe('near'));
    images.dispose();
    finish.forEach((resolve) => resolve());
  });

  it('keeps recovering on its own after an outage longer than every retry', async () => {
    vi.useFakeTimers();
    const loaded = new Set<string>();
    const refresh = vi.fn();
    let online = false;
    const images = loadSpotImages(['cake'], [], async (id) => {
      if (!online) throw new Error('offline');
      loaded.add(id);
    }, (id) => loaded.has(id), refresh);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(refresh).not.toHaveBeenCalled();
    online = true;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(refresh).toHaveBeenCalledWith('cake');
    images.dispose();
  });
});
