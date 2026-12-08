import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
// @ts-expect-error The admin entry points run directly as Node ESM.
import { createPlacementPublisher } from '../../apps/admin/icon-placement-publish.mjs';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../migrations/0002_icon_placements.sql', import.meta.url), 'utf8'));
  const api = createPlacementPublisher({
    origin: 'https://map.example',
    async request(url: URL) {
      if (url.pathname === '/releases/current.json') return Response.json({ snapshotPath: 'releases/v1/release.json' });
      if (url.pathname === '/releases/v1/release.json') return Response.json({
        spots: [{ id: 'shop' }],
        region: { sourceBounds: [139.5, 35.4, 139.55, 35.5] },
      });
      return Response.json(db.prepare('SELECT spot_id AS id, lon, lat, level FROM icon_placements').all());
    },
    async execute(sql: string) { return db.prepare(sql).all(); },
  });
  return { api, db };
}

describe('publishing owner icon positions', () => {
  it('saves, compares against the prior value, and restores the standard position on reset', async () => {
    const { api, db } = fixture();
    try {
      const first = { id: 'shop', lon: 139.522, lat: 35.440, level: 2 };
      expect(await api.publishPlacement({ ...first, expected: null })).toEqual(first);
      expect(await api.readPublishedPlacements()).toEqual([first]);
      const next = { ...first, lat: 35.441, level: 3 };
      await expect(api.publishPlacement({ ...next, expected: null })).rejects.toMatchObject({ status: 409 });
      expect(await api.publishPlacement({ ...next, expected: first })).toEqual(next);
      await expect(api.publishPlacement({ id: first.id, level: null, expected: first })).rejects.toMatchObject({ status: 409 });
      expect(await api.publishPlacement({ id: first.id, level: null, expected: next })).toBeNull();
      expect(await api.readPublishedPlacements()).toEqual([]);
    } finally { db.close(); }
  });

  it('keeps malformed coordinates, unsupported levels and unpublished spots out of storage', async () => {
    const { api, db } = fixture();
    try {
      const valid = { id: 'shop', lon: 139.522, lat: 35.440, level: 0, expected: null };
      await expect(api.publishPlacement({ ...valid, level: 4 })).rejects.toMatchObject({ status: 400 });
      await expect(api.publishPlacement({ ...valid, lon: 139.7 })).rejects.toMatchObject({ status: 400 });
      await expect(api.publishPlacement({ ...valid, id: "shop';DROP TABLE x" })).rejects.toMatchObject({ status: 400 });
      await expect(api.publishPlacement({ ...valid, id: 'draft-shop' })).rejects.toMatchObject({ status: 404 });
      expect(await api.readPublishedPlacements()).toEqual([]);
    } finally { db.close(); }
  });
});
