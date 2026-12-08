import { describe, expect, it, beforeEach } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const REPO = join(import.meta.dirname, '../..');
const ev = (id: string, url: string | null, st = 'official') => ({ id, sourceType: st, url, sourceRecordId: null, retrievedAt: '2026-12-01', checkedAt: '2026-12-01', license: 'facts', evidenceNote: 'n', rawHash: null, rightsStatus: 'allowed' });
const f = (v: unknown, ids: string[] = ['e1']) => ({ value: v, state: v == null ? 'unverified' : 'verified', evidenceIds: v == null ? [] : ids, checkedAt: v == null ? null : '2026-12-01' });
function spot(id: string, over: Record<string, unknown> = {}) {
  return { spot: { id, regionId: 'ryokuentoshi', name: f(`店${id}`), kana: null, category: 'cafe', tags: [], position: f([139.522, 35.4395]), positionPrecision: 'building', entrance: f(null),
    address: f('横浜市泉区緑園'), phone: f(null), officialUrl: f('https://example.com/'), hours: f({ text: '10:00〜18:00', closed: null }), businessState: f('operating'),
    shortNote: f('短い'), tagline: f('短'), description: f('説明'), amenities: [{ key: 'stroller', value: 'unknown', evidenceIds: [], checkedAt: null }, { key: 'highchair', value: 'yes', evidenceIds: ['e1'], checkedAt: '2026-12-01' }, { key: 'toilet', value: 'yes', evidenceIds: [], checkedAt: null }],
    assets: [], mapAssetId: 'shop.cafe.v1', priority: 50, minZoom: 15.6, publishState: 'published', version: 1, createdAt: '2026-12-01', updatedAt: '2026-12-01', ...over }, evidence: [ev('e1', 'https://example.com/')] };
}
let root = '';
function setup(spots: ReturnType<typeof spot>[], features: unknown[] = [], approved = true) {
  root = mkdtempSync(join(tmpdir(), 'machi-rel-'));
  for (const d of ['config/regions', 'data/spots', 'data/features', 'assets/rights', 'apps/web/public/a', 'apps/web/public/releases']) mkdirSync(join(root, d), { recursive: true });
  cpSync(join(REPO, 'config/regions/ryokuentoshi.json'), join(root, 'config/regions/ryokuentoshi.json'));
  for (const s of spots) writeFileSync(join(root, 'data/spots', `${s.spot.id}.json`), JSON.stringify(s));
  features.forEach((x, i) => writeFileSync(join(root, 'data/features', `f${i}.json`), JSON.stringify(x)));
  const ids = ['shop.cafe.v1', 'ui.feature.x'];
  writeFileSync(join(root, 'assets/rights/manifest.json'), JSON.stringify({ assets: ids.map((id) => ({ id, url: `/a/${id}.webp`, url2x: `/a/${id}.webp`, detailUrl: `/a/${id}.webp`, width: 512, height: 512, pixelRatio: 2, anchor: 'bottom', kind: 'building', isGeneric: true, approvedAt: approved ? '2026-12-01' : null, rightsStatus: approved ? 'allowed' : 'unknown' })) }));
  for (const id of ids) writeFileSync(join(root, 'apps/web/public/a', `${id}.webp`), 'x');
}
const run = (...a: string[]) => spawnSync(join(REPO, 'node_modules/.bin/tsx'), [join(REPO, 'scripts/release-prepare.ts'), ...a], { env: { ...process.env, MACHI_ROOT: root }, encoding: 'utf8' });
const current = () => JSON.parse(readFileSync(join(root, 'apps/web/public/releases/current.json'), 'utf8'));
const release = () => JSON.parse(readFileSync(join(root, 'apps/web/public', current().snapshotPath), 'utf8'));
beforeEach(() => { if (root) rmSync(root, { recursive: true, force: true }); });

describe('release:prepare publish rules', () => {
  it('projects only verified facts and evidenced amenities; unknown is never published', () => {
    setup([spot('a1'), spot('a2', { publishState: 'draft' })]);
    const r = run(); expect(r.status, r.stderr).toBe(0);
    const rel = release();
    expect(rel.spots.map((s: { id: string }) => s.id)).toEqual(['a1']);
    expect(rel.spots[0].amenities).toEqual([expect.objectContaining({ key: 'highchair', value: 'yes' })]);
    const sha = (require('node:crypto') as typeof import('node:crypto')).createHash('sha256').update(readFileSync(join(root, 'apps/web/public', current().snapshotPath))).digest('hex');
    expect(sha).toBe(current().snapshotSha256);
  });
  it('blocks fixture ids, prohibited sources and unapproved assets', () => {
    setup([spot('fixture-a')]); expect(run().status).toBe(1);
    const bad = spot('b1'); bad.evidence = [ev('e1', 'https://tabelog.com/x')]; bad.spot.officialUrl = f('https://tabelog.com/x');
    setup([bad]); const r = run(); expect(r.status).toBe(1); expect(r.stderr).toMatch(/prohibited evidence/);
    setup([spot('c1')], [], false); expect(run().status).toBe(1); expect(existsSync(join(root, 'apps/web/public/releases/current.json'))).toBe(false);
    setup([spot('c1')], [], false); expect(run('--preview').status).toBe(0);
  });
  it('drops closed shops and features with fewer than two published spots', () => {
    const feat = (ids: string[]) => ({ id: 'ft', regionId: 'ryokuentoshi', kicker: 'k', title: 't', summary: 's', spotIds: ids, spotNotes: {}, assetId: 'ui.feature.x', evidenceIds: [], checkedAt: '2026-12-01', publishState: 'published', version: 1 });
    setup([spot('d1'), spot('d2', { businessState: f('closed') })], [feat(['d1', 'd2'])]);
    const r = run(); expect(r.status, r.stderr).toBe(0);
    expect(release().spots.map((s: { id: string }) => s.id)).toEqual(['d1']);
    expect(release().features).toEqual([]);
  });
  it('a failing build keeps the previous current.json', () => {
    setup([spot('e1x')]); expect(run().status).toBe(0);
    const before = readFileSync(join(root, 'apps/web/public/releases/current.json'), 'utf8');
    writeFileSync(join(root, 'data/spots/bad.json'), '{"spot":{}}');
    expect(run().status).toBe(1);
    expect(readFileSync(join(root, 'apps/web/public/releases/current.json'), 'utf8')).toBe(before);
  });
});
