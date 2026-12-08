import { describe, expect, it } from 'vitest';
import worker, { escapeHtml, handleReport, SECURITY_HEADERS } from '../../workers/public/src/index';

class FakeD1 {
  rows: unknown[][] = [];
  prepare(sql: string) {
    const self = this;
    return { bind: (...a: unknown[]) => ({
      first: async () => ({
        n: sql.includes('client_hash')
          ? self.rows.filter((r) => r[5] === a[0] && String(r[6]) > String(a[1])).length
          : self.rows.filter((r) => String(r[6]) >= String(a[0])).length,
      }),
      run: async () => { if (!/^INSERT/.test(sql)) throw new Error('unexpected'); self.rows.push(a); return {}; },
    }) };
  }
}
const release = { releaseId: 'r1', spots: [{ id: 'cake-shop', name: 'ケーキ<店>', shortNote: '"焼き菓子"', description: 'x', category: 'cake' }], features: [{ id: 'oyatsu', title: 'おやつ', summary: 's' }] };
const ASSETS = { fetch: async (r: Request) => {
  const p = new URL(r.url).pathname;
  if (p === '/index.html') return new Response('<html><head><title>t</title></head><body></body></html>', { headers: { 'content-type': 'text/html' } });
  if (p === '/releases/current.json') return Response.json({ releaseId: 'r1', snapshotPath: 'releases/r1/release.json', snapshotSha256: 'x' });
  if (p === '/releases/r1/release.json') return Response.json(release);
  return new Response('static', { status: 200 });
} };
const env = () => ({ ASSETS, REPORTS_DB: new FakeD1() }) as never;
const post = (body: unknown, h: Record<string, string> = {}) => new Request('https://map.example/api/v1/reports', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });

describe('reports API', () => {
  it('accepts a valid report without personal data', async () => {
    const e = env(); const r = await handleReport(post({ spotId: 'cake-shop', kind: 'amenity', message: 'ベビーカーで入れました(11月)' }), e);
    expect(r.status).toBe(201); expect((e as unknown as { REPORTS_DB: FakeD1 }).REPORTS_DB.rows.length).toBe(1);
  });
  it('validates length, kind, spot id, content-type, origin', async () => {
    expect((await handleReport(post({ kind: 'info', message: '短い' }), env())).status).toBe(400);
    expect((await handleReport(post({ kind: 'x', message: '十分な長さのある本文です' }), env())).status).toBe(400);
    expect((await handleReport(post({ spotId: "1' OR 1=1 --", kind: 'info', message: '十分な長さのある本文です' }), env())).status).toBe(400);
    expect((await handleReport(new Request('https://map.example/api/v1/reports', { method: 'POST', body: 'a=b' }), env())).status).toBe(415);
    expect((await handleReport(post({ kind: 'info', message: '十分な長さのある本文です' }, { origin: 'https://evil.example' }), env())).status).toBe(403);
    const body = await (await handleReport(post({ kind: 'info', message: 'x'.repeat(501) }), env())).json() as { error: { code: string; requestId: string } };
    expect(body.error.code).toBe('bad_length'); expect(body.error.requestId).toBeTruthy();
  });
  it('honeypot stores nothing; rate limit after 3 in 10 minutes', async () => {
    const e = env(); const db = (e as unknown as { REPORTS_DB: FakeD1 }).REPORTS_DB;
    expect((await handleReport(post({ kind: 'info', message: '十分な長さのある本文です', website: 'http://spam' }), e)).status).toBe(201);
    expect(db.rows.length).toBe(0);
    for (let i = 0; i < 3; i++) expect((await handleReport(post({ kind: 'info', message: '十分な長さのある本文です' }), e)).status).toBe(201);
    expect((await handleReport(post({ kind: 'info', message: '十分な長さのある本文です' }), e)).status).toBe(429);
  });
});

describe('deep links & routing', () => {
  it('only exposes saved icon placement for currently published spots and has no public write method', async () => {
    const rows = [
      { id: 'cake-shop', lon: 139.522, lat: 35.44, level: 2 },
      { id: 'hidden-shop', lon: 139.523, lat: 35.44, level: 3 },
    ];
    const e = { ASSETS, REPORTS_DB: { prepare: () => ({ all: async () => ({ results: rows }) }) } } as never;
    const url = 'https://map.example/api/v1/icon-placements';
    const response = await worker.fetch(new Request(url), e);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual([rows[0]]);
    expect((await worker.fetch(new Request(url, { method: 'POST' }), e)).status).toBe(405);
  });
  it('injects escaped OG for public spots, 404+noindex for unknown ids', async () => {
    const r = await worker.fetch(new Request('https://map.example/s/cake-shop'), env());
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain('ケーキ&lt;店&gt;｜緑園都市のまちマップ');
    expect(html).toContain('&quot;焼き菓子&quot;');
    expect(html).not.toContain('<店>');
    expect(html).toContain('/og/r1/s-cake-shop.png');
    const g = await worker.fetch(new Request('https://map.example/s/not-public'), env());
    expect(g.status).toBe(404); expect(await g.text()).toContain('noindex');
    const home = await worker.fetch(new Request('https://map.example/'), env());
    expect(home.status).toBe(200); expect(await home.text()).not.toContain('noindex');
  });
  it('has no admin surface and sets security headers', async () => {
    for (const p of ['/api/admin/queue', '/admin/api/queue', '/api/v1/releases/r1/publish']) {
      const r = await worker.fetch(new Request(`https://map.example${p}`, { method: 'POST' }), env());
      expect(r.status === 404 || (r.status === 200 && (await r.text()) === 'static')).toBe(true);
    }
    const r = await worker.fetch(new Request('https://map.example/api/v1/reports'), env());
    expect(r.status).toBe(405);
    for (const k of Object.keys(SECURITY_HEADERS)) expect(r.headers.get(k)).toBe(SECURITY_HEADERS[k]);
    expect(r.headers.get('Permissions-Policy')).toContain('geolocation=(self)');
  });
  it('escapeHtml covers the five characters', () => { expect(escapeHtml(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;'); });
});
