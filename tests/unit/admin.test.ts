import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Server } from 'node:http';

const REPO = join(import.meta.dirname, '../..');
const PORT = 5399;
let server: Server; let root = ''; let csrf = '';
const url = (p: string) => `http://127.0.0.1:${PORT}${p}`;
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'machi-admin-'));
  mkdirSync(join(root, 'data/spots'), { recursive: true }); mkdirSync(join(root, 'data/staging'), { recursive: true });
  const src = JSON.parse(readFileSync(join(REPO, 'data/spots/patisserie-la-verdure.json'), 'utf8'));
  writeFileSync(join(root, 'data/spots/patisserie-la-verdure.json'), JSON.stringify(src));
  // A research row that matches the published spot except for its hours (no private research data needed).
  const v = (field: string) => src.spot[field]?.value ?? null;
  const staging = [{
    id: src.spot.id, name: v('name'), address: v('address'), phone: v('phone'), officialUrl: v('officialUrl'),
    hours: { text: '10:00〜19:00', closed: '月曜' }, businessState: v('businessState'),
    shortNote: v('shortNote'), description: v('description'), evidence: [], position: src.spot.position,
  }];
  writeFileSync(join(root, 'data/staging/spots_verified.json'), JSON.stringify(staging));
  // two releases: r-old (withdrawn) and r-cur
  for (const [rid, withdrawn] of [['20261130-aaaaaaaaaa', true], ['20261201-bbbbbbbbbb', false]] as const) {
    mkdirSync(join(root, 'data/releases', rid), { recursive: true }); mkdirSync(join(root, 'apps/web/public/releases', rid), { recursive: true });
    const text = JSON.stringify({ releaseId: rid });
    writeFileSync(join(root, 'apps/web/public/releases', rid, 'release.json'), text);
    const sha = (await import('node:crypto')).createHash('sha256').update(text).digest('hex');
    writeFileSync(join(root, 'data/releases', rid, 'manifest.json'), JSON.stringify({ releaseId: rid, snapshotSha256: sha }));
    if (withdrawn) writeFileSync(join(root, 'data/releases', rid, 'WITHDRAWN'), 'rights');
  }
  writeFileSync(join(root, 'apps/web/public/releases/current.json'), JSON.stringify({ releaseId: '20261201-bbbbbbbbbb' }));
  process.env.MACHI_ROOT = root; process.env.ADMIN_PORT = String(PORT);
  const mod = await import('../../apps/admin/server.mjs');
  server = mod.makeServer(); await new Promise<void>((r) => server.listen(PORT, '127.0.0.1', () => r()));
  csrf = (await (await fetch(url('/'))).text()).match(/const CSRF="([0-9a-f]+)"/)![1];
});
afterAll(() => server?.close());
const post = (p: string, body: unknown, headers: Record<string, string> = {}) => fetch(url(p), { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf': csrf, ...headers }, body: JSON.stringify(body) });

describe('local admin tool', () => {
  it('shows field-level diffs in the review queue', async () => {
    const q = await (await fetch(url('/api/queue'))).json() as { id: string; changes: { field: string }[] }[];
    expect(q[0].id).toBe('patisserie-la-verdure');
    expect(q[0].changes.map((c) => c.field)).toContain('hours');
  });
  it('rejects requests without CSRF token or from another Host', async () => {
    expect((await post('/api/decision', {}, { 'x-csrf': 'nope' })).status).toBe(403);
    const { request } = await import('node:http');
    const status = await new Promise<number>((res) => { const rq = request({ host: '127.0.0.1', port: PORT, path: '/api/queue', headers: { host: 'evil.example' } }, (r) => { r.resume(); res(r.statusCode!); }); rq.end(); });
    expect(status).toBe(421);
  });
  it('approves with optimistic locking (409 on stale version) and writes an audit log', async () => {
    expect((await post('/api/decision', { id: 'patisserie-la-verdure', decision: 'approve', expectedVersion: 99, fields: ['hours'] })).status).toBe(409);
    const v0 = JSON.parse(readFileSync(join(root, 'data/spots/patisserie-la-verdure.json'), 'utf8')).spot.version;
    const ok = await post('/api/decision', { id: 'patisserie-la-verdure', decision: 'approve', expectedVersion: v0, fields: ['hours'] });
    expect(ok.status).toBe(200);
    const s = JSON.parse(readFileSync(join(root, 'data/spots/patisserie-la-verdure.json'), 'utf8')).spot;
    expect(s.version).toBe(v0 + 1); expect(s.hours.value.text).toBe('10:00〜19:00');
    expect(readFileSync(join(root, 'data/audit.log.jsonl'), 'utf8')).toContain('"action":"approve"');
  });
  it('rollback refuses withdrawn releases and stale expectations', async () => {
    expect((await post('/api/rollback', { releaseId: '20261130-aaaaaaaaaa', expectedCurrentReleaseId: '20261201-bbbbbbbbbb' })).status).toBe(409);
    expect((await post('/api/rollback', { releaseId: '20261130-aaaaaaaaaa', expectedCurrentReleaseId: 'other' })).status).toBe(409);
    expect(readdirSync(join(root, 'data/releases')).length).toBe(2);
  });
});
