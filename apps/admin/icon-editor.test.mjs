import { once } from 'node:events';
import { request } from 'node:http';
import assert from 'node:assert/strict';
import test from 'node:test';
import { makeIconEditorServer } from './icon-editor.mjs';

const origin = 'https://editor.example.ts.net:8443';
const auth = {
  host: 'editor.example.ts.net:8443',
  'x-forwarded-host': 'editor.example.ts.net:8443',
  'x-forwarded-proto': 'https',
  'tailscale-user-login': 'owner@example.com',
};
const spot = { id: 'cafe', name: 'みどりカフェ', kana: 'みどりかふぇ', position: [139.52, 35.44] };
const draft = { id: 'cafe', lon: 139.521, lat: 35.441, level: 2, expected: null };

async function fixture(t) {
  let saved;
  const server = makeIconEditorServer({
    origin,
    tailscaleLogin: 'owner@example.com',
    publicOrigin: 'https://map.example.com',
    readPublicRelease: async () => ({
      region: { center: [139.52, 35.44], sourceBounds: [139.5, 35.42, 139.54, 35.46] },
      spots: [spot], assets: [],
    }),
    readFloors: async () => ({ cafe: { floor: 3, displayAnchor: { position: [139.522, 35.442] } } }),
    readPublishedPlacements: async () => saved ? [saved] : [],
    publishPlacement: async ({ expected, ...placement }) => {
      if (JSON.stringify(expected) !== JSON.stringify(saved
        ? { lon: saved.lon, lat: saved.lat, level: saved.level } : null)) {
        throw Object.assign(new Error('conflict'), { status: 409 });
      }
      saved = placement.level === null ? undefined : placement;
      return saved ?? null;
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return function send(path, headers = auth, body) {
    const content = body === undefined ? '' : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1', port: server.address().port, path, method: content ? 'POST' : 'GET',
        headers: content ? { 'content-type': 'application/json', ...headers, 'content-length': Buffer.byteLength(content) } : headers,
      }, (res) => {
        let value = '';
        res.setEncoding('utf8').on('data', (chunk) => { value += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: value }));
      });
      req.on('error', reject);
      req.end(content);
    });
  };
}

test('rejects direct access, untrusted identity, aliases and cross-origin requests', async (t) => {
  const send = await fixture(t);
  for (const headers of [
    {}, { ...auth, host: 'wrong.example:8443' }, { ...auth, 'x-forwarded-proto': 'http' },
    { ...auth, 'tailscale-user-login': 'other@example.com' },
    { ...auth, 'tailscale_user_login': 'owner@example.com' },
    { ...auth, 'tailscale-user-login': ['owner@example.com', 'owner@example.com'] },
    { ...auth, origin: 'https://elsewhere.example' },
  ]) {
    assert.equal((await send('/api/editor-state', headers)).status, 403);
  }
  for (const headers of [auth, { ...auth, origin: 'null' }, { ...auth, origin: 'https://editor.example.ts.net' }]) {
    assert.equal((await send('/api/placements', headers, draft)).status, 403);
  }
  const page = await send('/');
  assert.equal(page.status, 200);
  assert.match(page.headers['cache-control'], /no-store/);
  assert.match(page.body, /本番に反映/);
  const worker = await send('/maplibre/maplibre-gl-worker.mjs?v=6.20.0');
  assert.equal(worker.status, 200);
  assert.match(worker.headers['content-type'], /^text\/javascript/);
});

test('only edits released spots and preserves the latest placement after a stale write', async (t) => {
  const send = await fixture(t);
  const headers = { ...auth, origin };
  assert.deepEqual(JSON.parse((await send('/api/editor-state')).body).spots, [
    { id: 'cafe', name: 'みどりカフェ', kana: 'みどりかふぇ', position: [139.522, 35.442], level: 3, placement: null },
  ]);
  for (const [patch, status] of [
    [{ id: 'not-public' }, 404], [{ level: 1 }, 400], [{ lon: 150 }, 400], [{ expected: {} }, 400],
  ]) {
    assert.equal((await send('/api/placements', headers, { ...draft, ...patch })).status, status);
  }
  assert.equal((await send('/api/placements', { ...headers, 'content-type': 'text/plain' }, draft)).status, 415);
  assert.equal((await send('/api/placements', headers, draft)).status, 200);
  assert.equal((await send('/api/placements', headers, { ...draft, level: 3 })).status, 409);
  const saved = JSON.parse((await send('/api/editor-state')).body).spots[0].placement;
  assert.deepEqual(saved, { lon: 139.521, lat: 35.441, level: 2 });
  assert.equal((await send('/api/placements', headers, { ...draft, level: 3, expected: saved })).status, 200);
  assert.equal(JSON.parse((await send('/api/editor-state')).body).spots[0].placement.level, 3);
});

test('restores the standard position only when the previously saved placement still matches', async (t) => {
  const send = await fixture(t);
  const headers = { ...auth, origin };
  const { id, expected, ...placement } = draft;
  assert.equal((await send('/api/placements', headers, draft)).status, 200);
  assert.equal((await send('/api/placements', headers, { id, level: null, expected })).status, 400);
  assert.equal((await send('/api/placements', headers, { id, level: null, expected: { ...placement, level: 3 } })).status, 409);
  const response = await send('/api/placements', headers, { id, level: null, expected: placement });
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(response.body), { placement: null });
  assert.equal(JSON.parse((await send('/api/editor-state')).body).spots[0].placement, null);
});

test('local loopback mode works without Tailscale and rejects proxied or cross-origin requests', async (t) => {
  let saved;
  const server = makeIconEditorServer({
    origin: 'http://127.0.0.1:5329',
    publicOrigin: 'http://127.0.0.1:8787',
    readPublicRelease: async () => ({
      region: { center: [139.52, 35.44], sourceBounds: [139.5, 35.42, 139.54, 35.46] },
      spots: [spot], assets: [],
    }),
    readFloors: async () => ({}),
    readPublishedPlacements: async () => saved ? [saved] : [],
    publishPlacement: async ({ expected, ...placement }) => {
      saved = placement.level === null ? undefined : placement;
      return saved ?? null;
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const localHeaders = { host: '127.0.0.1:5329' };
  const send = (path, headers = localHeaders, body) => {
    const content = body === undefined ? '' : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1', port: server.address().port, path, method: content ? 'POST' : 'GET',
        headers: content ? { 'content-type': 'application/json', ...headers, 'content-length': Buffer.byteLength(content) } : headers,
      }, (res) => {
        let value = '';
        res.setEncoding('utf8').on('data', (chunk) => { value += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: value }));
      });
      req.on('error', reject);
      req.end(content);
    });
  };
  assert.equal((await send('/api/editor-state', localHeaders)).status, 200);
  assert.equal((await send('/api/editor-state', { host: 'evil.example:5329' })).status, 403);
  assert.equal((await send('/api/editor-state', { ...localHeaders, 'x-forwarded-host': '127.0.0.1:5329' })).status, 403);
  assert.equal((await send('/api/placements', { ...localHeaders, origin: 'https://evil.example' }, draft)).status, 403);
  assert.equal((await send('/api/placements', { ...localHeaders, origin: 'http://127.0.0.1:5329' }, draft)).status, 200);
});
